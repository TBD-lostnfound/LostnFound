import type { Hono } from "hono";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { identity } from "./auth.js";
import { readState, transaction, takeLimit, type State } from "./state.js";
import { ITEM_TYPES, COLORS, type Item } from "./schema.js";
import { CAMPUS_AREAS } from "./pipeline/areas.js";
import { publicItem } from "./pipeline/ingest.js";
import { photoAllowed } from "./maintenance.js";
import { typeForSearch, rank } from "../../shared/matching.js";
import { config } from "./config.js";
import type { LostPost } from "./extensions-types.js";
import { creditReturn, audit } from "./staff-policy.js";
const publicPost = (p: LostPost) => ({
  id: p.id,
  item_type: p.item_type,
  colors: p.colors,
  area: p.area,
  lost_at: p.lost_at,
  rewardCents: p.rewardCents,
  status: p.status,
});
const postInput = z
  .object({
    item_type: z.enum(ITEM_TYPES),
    colors: z.array(z.enum([...COLORS, "multicolor"])).max(16),
    area: z.enum(["", ...CAMPUS_AREAS]),
    lost_at: z.iso.date(),
    details: z.string().trim().min(5).max(2000),
    serial: z.string().trim().max(80).default(""),
    rewardCents: z.number().int().min(0).max(20000).default(0),
    public: z.boolean().default(false),
  })
  .strict();
export function registerPublicExtensions(app: Hono) {
  app.get("/api/public/campus/desks", async (c) =>
    c.json({
      desks: (await readState()).extensions.desks.filter((d) => d.active),
    }),
  );
  app.get("/api/public/community", async (c) => {
    const s = await readState();
    const feed = s.items.filter(
      (i) =>
        !i.deletion_pending &&
        i.finder_report?.public_listing &&
        (!config.safetyEnabled || i.photo_safety?.status === "approved") &&
        i.system.status !== "withdrawn",
    );
    return c.json({
      lost: s.extensions.posts
        .filter((p) => p.public && p.status === "open")
        .slice(-100)
        .reverse()
        .map(publicPost),
      found: feed
        .filter((i) => i.system.status === "available")
        .slice(-100)
        .reverse()
        .map((i) => ({
          id: i.id,
          item_type: i.item_type,
          colors: i.colors,
          area: i.area ?? "",
          found_at: i.found_at.slice(0, 10),
          mode: i.finder_report?.report_mode ?? "collected",
        })),
      history: feed
        .filter((i) => i.system.status === "resolved")
        .slice(-100)
        .reverse()
        .map((i) => ({
          id: i.id,
          item_type: i.item_type,
          returned_at: i.system.closed_at?.slice(0, 10) ?? null,
        })),
      sponsors: s.extensions.sponsors
        .filter((s) => s.active)
        .map(({ id, name, url }) => ({ id, name, url })),
      payments: {
        donations: Boolean(config.stripeKey && config.stripeWebhook),
        subscriptions: Boolean(
          config.stripeKey &&
            config.stripeWebhook &&
            config.stripeSubscriptionPrice,
        ),
      },
      notice:
        "Only explicitly shared coarse summaries appear here. No names, private notes, serial numbers, claim evidence or original photos are public. FoundYou is not an official institutional service.",
    });
  });
}
export function registerExtensions(accounts: Hono) {
  accounts.get("/lost-posts", async (c) => {
    const auth = await identity(c);
    if (!auth) return c.json({ error: "Sign in first." }, 401);
    const s = await transaction((s) => {
      for (const i of s.items.filter((i) => i.owner_id === auth.user.id))
        creditReturn(s, i);
      return s;
    });
    const posts = s.extensions.posts
      .filter((p) => p.userId === auth.user.id)
      .map((p) => ({
        ...p,
        suggestions: s.extensions.similar
          .filter((r) => r.postId === p.id)
          .map((r) => {
            const i = s.items.find(
              (i) =>
                i.id === r.itemId &&
                photoAllowed(i) &&
                i.system.status === "available",
            );
            return i ? { id: r.id, item: publicItem(i) } : null;
          })
          .filter(Boolean),
      }));
    return c.json({
      posts,
      returnPoints:
        s.users.find((u) => u.id === auth.user.id)?.returnPoints ?? 0,
      supporter: Boolean(auth.user.supporter?.active),
    });
  });
  accounts.post("/lost-posts", async (c) => {
    const a = (await identity(c))!;
    if (!(await takeLimit(`lost-post:${a.user.id}`, 10, 86400000)))
      return c.json({ error: "Daily lost-report limit reached." }, 429);
    const p = postInput.safeParse(await c.req.json().catch(() => null));
    if (!p.success)
      return c.json(
        {
          error:
            "Choose a valid item type, date, location and private description. Rewards may be $0–$200.",
        },
        400,
      );
    if (
      p.data.lost_at >
      new Date().toLocaleDateString("en-CA", { timeZone: config.timeZone })
    )
      return c.json({ error: "The lost date cannot be in the future." }, 400);
    const now = new Date().toISOString(),
      id = randomUUID();
    await transaction((s) =>
      s.extensions.posts.push({
        ...p.data,
        id,
        userId: a.user.id,
        status: "open",
        revision: 1,
        createdAt: now,
        updatedAt: now,
      }),
    );
    return c.json({ id }, 201);
  });
  accounts.patch("/lost-posts/:id", async (c) => {
    const a = (await identity(c))!,
      p = z
        .object({
          revision: z.number().int().positive(),
          status: z.enum(["open", "resolved", "withdrawn"]),
          public: z.boolean(),
        })
        .strict()
        .safeParse(await c.req.json().catch(() => null));
    if (!p.success)
      return c.json({ error: "Choose a status and sharing setting." }, 400);
    const status = await transaction((s) => {
      const x = s.extensions.posts.find(
        (x) => x.id === c.req.param("id") && x.userId === a.user.id,
      );
      if (!x) return 404;
      if (x.revision !== p.data.revision) return 409;
      x.status = p.data.status;
      x.public = p.data.public;
      x.revision++;
      x.updatedAt = new Date().toISOString();
      return 200;
    });
    return c.json(
      status === 200
        ? { ok: true }
        : { error: "Report changed or was not found." },
      status as 200 | 404 | 409,
    );
  });
  accounts.delete("/lost-posts/:id", async (c) => {
    const a = (await identity(c))!;
    const deleted = await transaction((s) => {
      if (
        !s.extensions.posts.some(
          (p) => p.id === c.req.param("id") && p.userId === a.user.id,
        )
      )
        return false;
      s.extensions.posts = s.extensions.posts.filter(
        (p) => p.id !== c.req.param("id"),
      );
      s.extensions.similar = s.extensions.similar.filter(
        (r) => r.postId !== c.req.param("id"),
      );
      return true;
    });
    return c.json(
      deleted ? { ok: true } : { error: "Not found." },
      deleted ? 200 : 404,
    );
  });
  accounts.post("/lost-posts/:id/similar", async (c) => {
    const a = (await identity(c))!,
      p = z
        .object({ itemId: z.string().max(80) })
        .strict()
        .safeParse(await c.req.json().catch(() => null));
    if (!p.success)
      return c.json(
        { error: "Choose one of your collected found-item reports." },
        400,
      );
    if (!(await takeLimit(`similar:${a.user.id}`, 15, 86400000)))
      return c.json({ error: "Suggestion limit reached." }, 429);
    const status = await transaction((s) => {
      const post = s.extensions.posts.find(
          (p) => p.id === c.req.param("id") && p.public && p.status === "open",
        ),
        item = s.items.find(
          (i) =>
            i.id === p.data.itemId &&
            i.owner_id === a.user.id &&
            i.system.status === "available" &&
            photoAllowed(i),
        );
      if (!post || !item) return 404;
      if (
        post.userId === a.user.id ||
        typeForSearch(post.item_type) !== typeForSearch(item.item_type)
      )
        return 409;
      if (
        !s.extensions.similar.some(
          (r) => r.postId === post.id && r.itemId === item.id,
        )
      )
        s.extensions.similar.push({
          id: randomUUID(),
          postId: post.id,
          itemId: item.id,
          finderId: a.user.id,
          createdAt: new Date().toISOString(),
        });
      return 201;
    });
    return c.json(
      status === 201
        ? { ok: true }
        : {
            error:
              "Use your own matching collected report. Self-suggestions and unrelated types are not accepted.",
          },
      status as 201 | 404 | 409,
    );
  });
  accounts.post("/find-matches", async (c) => {
    const a = await identity(c);
    if (!a) return c.json({ error: "Sign in first." }, 401);
    const p = z
      .object({
        item_type: z.enum(ITEM_TYPES),
        colors: z.array(z.enum([...COLORS, "multicolor"])).max(16),
        area: z.enum(["", ...CAMPUS_AREAS]),
        lost_at: z.iso.date(),
        keywords: z.string().trim().max(200).default(""),
        broaden: z.boolean().default(false),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!p.success) return c.json({ error: "Check the search fields." }, 400);
    if (!(await takeLimit(`manual-search:${a.user.id}`, 60, 3600000)))
      return c.json({ error: "Search limit reached." }, 429);
    const items = (await readState()).items.filter((i) => photoAllowed(i));
    const args = {
      ...p.data,
      area: p.data.broaden ? "" : p.data.area,
      lost_after: p.data.lost_at,
    };
    const matches = rank(items, args);
    return c.json({
      items: matches.slice(0, 20).map(publicItem),
      canBroaden: Boolean(
        p.data.area && !p.data.broaden && matches.length === 0,
      ),
    });
  });
  accounts.get("/staff/desks", async (c) => {
    const e = (await readState()).extensions;
    return c.json({
      desks: e.desks,
      sponsors: e.sponsors,
      revision: e.configRevision,
    });
  });
  accounts.put("/staff/desks", async (c) => {
    const p = z
      .object({
        revision: z.number().int().nonnegative(),
        desks: z
          .array(
            z
              .object({
                id: z.uuid(),
                name: z.string().trim().min(2).max(100),
                area: z.enum(CAMPUS_AREAS as [string, ...string[]]),
                lat: z.number().min(-90).max(90),
                lng: z.number().min(-180).max(180),
                instructions: z.string().max(1000),
                hours: z.string().max(300),
                sensitive: z.boolean(),
                active: z.boolean(),
              })
              .strict(),
          )
          .max(30),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (
      !p.success ||
      new Set(p.data.desks.map((d) => d.id)).size !== p.data.desks.length
    )
      return c.json(
        { error: "Provide up to 30 valid, uniquely identified desks." },
        400,
      );
    const revision = await transaction((s) => {
      if (s.extensions.configRevision !== p.data.revision) return null;
      s.extensions.desks = p.data.desks;
      return ++s.extensions.configRevision;
    });
    return revision === null
      ? c.json({ error: "Configuration changed. Refresh before saving." }, 409)
      : c.json({ ok: true, revision });
  });
  accounts.put("/staff/sponsors", async (c) => {
    const p = z
      .object({
        revision: z.number().int().nonnegative(),
        sponsors: z
          .array(
            z
              .object({
                id: z.uuid(),
                name: z.string().trim().min(2).max(100),
                url: z
                  .url()
                  .max(2000)
                  .refine(
                    (u) =>
                      new URL(u).protocol === "https:" &&
                      !new URL(u).username &&
                      !new URL(u).password,
                  ),
                active: z.boolean(),
              })
              .strict(),
          )
          .max(20),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!p.success)
      return c.json({ error: "Use a name and HTTPS sponsor website." }, 400);
    const revision = await transaction((s) => {
      if (s.extensions.configRevision !== p.data.revision) return null;
      s.extensions.sponsors = p.data.sponsors;
      return ++s.extensions.configRevision;
    });
    return revision === null
      ? c.json({ error: "Configuration changed. Refresh before saving." }, 409)
      : c.json({ ok: true, revision });
  });
}
