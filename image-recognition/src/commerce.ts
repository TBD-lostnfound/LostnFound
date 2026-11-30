import type { Hono } from "hono";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config } from "./config.js";
import { digest, identity } from "./auth.js";
import { readState, transaction, takeLimit } from "./state.js";
const enabled = () => Boolean(config.stripeKey && config.stripeWebhook);
const safeUrl = (value: unknown, host: string) => {
  try {
    const u = new URL(String(value));
    return u.protocol === "https:" &&
      u.hostname === host &&
      !u.username &&
      !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
};
async function stripe(path: string, body: URLSearchParams, id: string) {
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.stripeKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": id,
    },
    body,
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok)
    throw Error(
      "The payment provider could not start this request. No payment is confirmed.",
    );
  return r.json();
}
export function registerCommerce(accounts: Hono, app?: Hono) {
  accounts.post("/support/checkout", async (c) => {
    const a = (await identity(c))!;
    if (!enabled())
      return c.json(
        { error: "Payments are not configured. No charge was created." },
        503,
      );
    if (!(await takeLimit(`checkout:${a.user.id}`, 10, 3600000)))
      return c.json(
        { error: "Please wait before starting another checkout." },
        429,
      );
    const p = z
      .object({
        clientId: z.uuid(),
        kind: z.enum(["donation", "subscription", "sponsorship"]),
        amount: z.number().int().min(100).max(100000),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!p.success)
      return c.json({ error: "Choose an amount of $1–$1,000." }, 400);
    if (p.data.kind === "subscription" && !config.stripeSubscriptionPrice)
      return c.json({ error: "A subscription price is not configured." }, 503);
    const key = `${a.user.id}/${p.data.clientId}`;
    const old = (await readState()).extensions.checkouts.find(
      (x) => x.id === key,
    );
    if (old && (old.kind !== p.data.kind || old.amount !== p.data.amount))
      return c.json(
        { error: "Use a new checkout request for changed details." },
        409,
      );
    if (old?.url) return c.json({ url: old.url });
    const reserved = await transaction((s) => {
      if (
        p.data.kind === "subscription" &&
        (s.users.find((u) => u.id === a.user.id)?.supporter?.active ||
          s.extensions.checkouts.some(
            (x) =>
              x.id !== key &&
              x.userId === a.user.id &&
              x.kind === "subscription" &&
              x.status !== "expired" &&
              Date.parse(x.createdAt) > Date.now() - 86400000,
          ))
      )
        return false;
      if (!s.extensions.checkouts.some((x) => x.id === key))
        s.extensions.checkouts.push({
          id: key,
          userId: a.user.id,
          kind: p.data.kind,
          amount: p.data.amount,
          status: "pending",
          createdAt: new Date().toISOString(),
        });
      return true;
    });
    if (!reserved)
      return c.json(
        {
          error:
            "A subscription is already active or a checkout is pending. Use the existing checkout or billing portal.",
        },
        409,
      );
    const params = new URLSearchParams({
      mode: p.data.kind === "subscription" ? "subscription" : "payment",
      success_url: config.publicOrigin + "/community/support?checkout=returned",
      cancel_url: config.publicOrigin + "/community/support?checkout=cancelled",
      client_reference_id: key,
      "metadata[foundyou_request]": key,
      "line_items[0][quantity]": "1",
    });
    if (p.data.kind === "subscription") {
      params.set("line_items[0][price]", config.stripeSubscriptionPrice);
      params.set("subscription_data[metadata][foundyou_request]", key);
    } else {
      params.set("line_items[0][price_data][currency]", "usd");
      params.set(
        "line_items[0][price_data][unit_amount]",
        String(p.data.amount),
      );
      params.set(
        "line_items[0][price_data][product_data][name]",
        p.data.kind === "sponsorship"
          ? "FoundYou voluntary sponsorship contribution"
          : "FoundYou voluntary donation",
      );
    }
    try {
      const session = await stripe(
          "checkout/sessions",
          params,
          "foundyou-" + digest(key),
        ),
        url = safeUrl(session.url, "checkout.stripe.com");
      if (!url || typeof session.id !== "string")
        throw Error("Invalid checkout response.");
      await transaction((s) => {
        const x = s.extensions.checkouts.find((x) => x.id === key)!;
        x.sessionId = session.id;
        x.url = url;
      });
      return c.json({ url });
    } catch {
      return c.json(
        {
          error:
            "Could not start checkout. Retry with the same request; no payment is confirmed.",
        },
        502,
      );
    }
  });
  accounts.get("/support/payments", async (c) => {
    const a = await identity(c);
    if (!a) return c.json({ error: "Sign in first." }, 401);
    return c.json({
      payments: (await readState()).extensions.checkouts
        .filter((x) => x.userId === a.user.id)
        .slice(-50)
        .map(({ id, kind, amount, status, createdAt }) => ({
          id,
          kind,
          amount: kind === "subscription" ? null : amount,
          status,
          createdAt,
        })),
      supporter: a.user.supporter?.active ?? false,
    });
  });
  accounts.post("/support/portal", async (c) => {
    const a = (await identity(c))!,
      records = (await readState()).extensions.checkouts
        .filter((x) => x.userId === a.user.id && x.customerId)
        .reverse();
    const customer = (
      records.find(
        (x) => x.subscriptionId === a.user.supporter?.subscriptionId,
      ) ||
      records.find((x) => x.kind === "subscription") ||
      records[0]
    )?.customerId;
    if (!enabled() || !customer)
      return c.json(
        { error: "No provider-managed customer is available." },
        409,
      );
    try {
      const p = await stripe(
          "billing_portal/sessions",
          new URLSearchParams({
            customer,
            return_url: config.publicOrigin + "/community/support",
          }),
          "portal-" + a.user.id + "-" + Math.floor(Date.now() / 60000),
        ),
        url = safeUrl(p.url, "billing.stripe.com");
      return url
        ? c.json({ url })
        : c.json({ error: "The billing portal is unavailable." }, 502);
    } catch {
      return c.json({ error: "The billing portal is unavailable." }, 502);
    }
  });
  if (app)
    app.post("/api/integrations/stripe", async (c) => {
      if (!enabled()) return c.json({ error: "Not configured." }, 503);
      const raw = await c.req.text();
      if (Buffer.byteLength(raw) > 128000)
        return c.json({ error: "Event too large." }, 413);
      const parts = (c.req.header("stripe-signature") ?? "")
          .split(",")
          .map((p) => p.split("=")),
        timestamp = parts.find((p) => p[0] === "t")?.[1];
      if (
        !timestamp ||
        !/^\d+$/.test(timestamp) ||
        Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
      )
        return c.json({ error: "Invalid signature." }, 400);
      const wanted = createHmac("sha256", config.stripeWebhook)
        .update(timestamp + "." + raw)
        .digest("hex");
      if (
        !parts.some(
          ([k, v]) =>
            k === "v1" &&
            /^[a-f0-9]{64}$/.test(v ?? "") &&
            timingSafeEqual(Buffer.from(v), Buffer.from(wanted)),
        )
      )
        return c.json({ error: "Invalid signature." }, 400);
      let event;
      try {
        event = JSON.parse(raw);
      } catch {
        return c.json({ error: "Invalid event." }, 400);
      }
      if (
        !Number.isInteger(event.created) ||
        typeof event.id !== "string" ||
        !event.id.startsWith("evt_") ||
        typeof event.type !== "string" ||
        !event.data?.object
      )
        return c.json({ error: "Invalid event." }, 400);
      await transaction((s) => {
        if (s.extensions.stripeEvents.includes(event.id)) return;
        const o = event.data.object;
        if (
          [
            "checkout.session.completed",
            "checkout.session.async_payment_succeeded",
            "checkout.session.expired",
          ].includes(event.type)
        ) {
          const x = s.extensions.checkouts.find(
            (x) =>
              x.id === o.client_reference_id &&
              o.metadata?.foundyou_request === x.id &&
              (!x.sessionId || x.sessionId === o.id),
          );
          if (x) {
            x.sessionId = o.id;
            if (
              event.type === "checkout.session.expired" &&
              x.status !== "paid"
            )
              x.status = "expired";
            else if (
              o.payment_status === "paid" &&
              o.currency === "usd" &&
              (x.kind === "subscription" || o.amount_total === x.amount)
            ) {
              x.status = "paid";
              if (typeof o.customer === "string") x.customerId = o.customer;
              if (
                x.kind === "subscription" &&
                typeof o.subscription === "string"
              )
                x.subscriptionId = o.subscription;
            } else if (
              x.kind === "subscription" &&
              o.payment_status === "no_payment_required" &&
              x.status === "pending"
            ) {
              x.status = "confirmed";
              if (typeof o.customer === "string") x.customerId = o.customer;
              if (typeof o.subscription === "string")
                x.subscriptionId = o.subscription;
            }
          }
        }
        if (
          [
            "customer.subscription.created",
            "customer.subscription.updated",
            "customer.subscription.deleted",
          ].includes(event.type)
        ) {
          const x = s.extensions.checkouts.find(
            (x) =>
              x.subscriptionId === o.id ||
              x.id === o.metadata?.foundyou_request,
          );
          const u = x && s.users.find((u) => u.id === x.userId);
          if (
            x &&
            u &&
            x.kind === "subscription" &&
            typeof o.id === "string" &&
            (event.created > (u.supporter?.eventCreated ?? 0) ||
              (event.created === (u.supporter?.eventCreated ?? 0) &&
                event.type === "customer.subscription.deleted"))
          ) {
            x.subscriptionId = o.id;
            if (typeof o.customer === "string") x.customerId = o.customer;
            u.supporter = {
              subscriptionId: o.id,
              active:
                ["active", "trialing"].includes(o.status) &&
                event.type !== "customer.subscription.deleted",
              checkedAt: new Date().toISOString(),
              eventCreated: event.created,
            };
          }
        }
        s.extensions.stripeEvents.push(event.id);
        s.extensions.stripeEvents = s.extensions.stripeEvents.slice(-10000);
      });
      return c.json({ received: true });
    });
}
