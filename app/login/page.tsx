import type { Metadata } from "next";
import LinkChunkAnchor from "@/components/LinkChunkAnchor";
import AuthForm from "@/components/AuthForm";

export const metadata: Metadata = { title: "Sign in · 10BONDS", robots: { index: false, follow: true } };

export default function Login() {
  return <><AuthForm mode="login" /><LinkChunkAnchor /></>;
}
