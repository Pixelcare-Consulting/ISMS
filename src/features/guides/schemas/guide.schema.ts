import { z } from "zod";

export const guideTitleSchema = z.string().trim().min(1, "Title is required").max(120, "Title is too long");

export const guideLinkSchema = z
  .string()
  .trim()
  .url("Enter a valid link")
  .refine((value) => value.startsWith("https://"), "Link must start with https://");

export const guideKindSchema = z.enum(["video", "link"]);
