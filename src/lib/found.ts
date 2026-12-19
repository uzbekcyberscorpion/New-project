import "server-only";
import { notFound } from "next/navigation";
import { AppError } from "@/server/errors";

/** "Topilmadi" biznes xatosini 404 sahifasiga aylantiradi. */
export async function found<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
}
