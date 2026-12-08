"use client";

import styles from "./ChatGptSignInButton.module.css";
import type { ButtonHTMLAttributes } from "react";

type Props = {
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
  opensDialog?: boolean;
  intent?: "signin" | "continue";
};

// Official SIWC wording and logo: https://developers.openai.com/siwc/website
// Deliberately independent of OmniRoute's gradient/primary-color button styling.
export default function ChatGptSignInButton({
  href,
  onClick,
  disabled,
  busy,
  opensDialog,
  intent = "signin",
}: Props) {
  const className =
    styles.brand +
    " inline-flex min-h-11 max-w-full items-center justify-center gap-2.5 rounded-xl border px-5 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current disabled:cursor-not-allowed disabled:opacity-50";
  const content = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- bundled official SVGs, no image optimization needed */}
      <img
        src="/providers/chatgpt-logo-white.svg"
        alt=""
        width={21}
        height={21}
        className={styles.lightLogo}
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- matching official asset for the dark theme */}
      <img
        src="/providers/chatgpt-logo-black.svg"
        alt=""
        width={21}
        height={21}
        className={styles.darkLogo}
      />
      <span>{intent === "continue" ? "Continue with ChatGPT" : "Sign in with ChatGPT"}</span>
    </>
  );
  if (href) {
    return (
      <a className={className} href={href} target="_blank" rel="noreferrer">
        {content}
      </a>
    );
  }
  const popup: ButtonHTMLAttributes<HTMLButtonElement>["aria-haspopup"] = opensDialog
    ? "dialog"
    : undefined;
  // kit-exception: the authorization control uses the official OpenAI sign-in branding.
  return (
    <button
      type="button"
      className={className}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      aria-haspopup={popup}
    >
      {content}
    </button>
  );
}
