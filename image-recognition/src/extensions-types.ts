export interface LostPost {
  id: string;
  userId: string;
  item_type: string;
  colors: string[];
  area: string;
  lost_at: string;
  details: string;
  serial: string;
  rewardCents: number;
  public: boolean;
  status: "open" | "resolved" | "withdrawn";
  revision: number;
  createdAt: string;
  updatedAt: string;
}
export interface SimilarReport {
  id: string;
  postId: string;
  itemId: string;
  finderId: string;
  createdAt: string;
}
export interface Desk {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  instructions: string;
  hours: string;
  sensitive: boolean;
  active: boolean;
}
export interface Checkout {
  id: string;
  userId: string;
  kind: "donation" | "subscription" | "sponsorship";
  amount: number;
  sessionId?: string;
  url?: string;
  customerId?: string;
  status: "pending" | "paid" | "confirmed" | "expired";
  createdAt: string;
  subscriptionId?: string;
}
export interface Sponsor {
  id: string;
  name: string;
  url: string;
  active: boolean;
}
export interface Extensions {
  configRevision: number;
  posts: LostPost[];
  similar: SimilarReport[];
  desks: Desk[];
  sponsors: Sponsor[];
  checkouts: Checkout[];
  stripeEvents: string[];
  ssoFlows: {
    state: string;
    browser: string;
    verifier: string;
    nonce: string;
    expires: number;
  }[];
}
export const emptyExtensions = (): Extensions => ({
  configRevision: 0,
  posts: [],
  similar: [],
  desks: [],
  sponsors: [],
  checkouts: [],
  stripeEvents: [],
  ssoFlows: [],
});
