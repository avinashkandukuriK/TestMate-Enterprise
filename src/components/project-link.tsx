"use client";
import Link from "next/link";
import type { ComponentProps } from "react";
import { usePathname } from "next/navigation";
export default function ProjectLink({
  href,
  ...rest
}: ComponentProps<typeof Link>) {
  const prefix =
    usePathname().match(/^\/projects\/[a-z0-9-]+(?=\/)/)?.[0] || "";
  return (
    <Link {...rest} href={typeof href === "string" ? prefix + href : href} />
  );
}
