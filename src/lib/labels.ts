import type { ShipmentStatus } from "@/server/shipments";

export const STATUS_TONE: Record<ShipmentStatus, "gray" | "blue" | "yellow" | "green" | "red" | "purple"> = {
  draft: "gray",
  ordered: "purple",
  in_transit: "blue",
  customs: "yellow",
  received: "green",
  cancelled: "red",
};
