"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { htmlLang } from "@/lib/htmlLang";

// The root layout is not drawn again on client-side navigation, so <html lang> is kept in step with the page here.
export default function HtmlLang() {
  const pathname = usePathname();
  useEffect(() => {
    document.documentElement.lang = htmlLang(pathname, document.cookie.match(/(?:^|; )tb_lang=([a-z]{2})/)?.[1]);
  }, [pathname]);
  return null;
}
