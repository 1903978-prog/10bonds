import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GlobalError from "@/app/global-error";
import PageError from "@/app/error";
import NotFound from "@/app/not-found";

// The vitest setup compiles JSX the classic way (React.createElement), so the components find React as a global here.
(globalThis as { React?: unknown }).React = React;

// The three "something is wrong" pages: each renders, offers a way out, and never shows the error itself (it goes to the log only).
const boom = Object.assign(new Error("secret db host ep-123.neon.tech"), { digest: "abc" });
const render = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("error pages", () => {
  it("global error page (root layout failed): its own html/body, try again, home link, noindex, no error text", () => {
    const html = render(createElement(GlobalError, { error: boom, reset: () => {} }));
    expect(html).toContain("<html");
    expect(html).toContain("<body");
    expect(html).toContain("Something went wrong");
    expect(html).toContain("Try again");
    expect(html).toContain('href="/"');
    expect(html).toContain('name="robots" content="noindex"');
    expect(html).not.toContain("neon.tech");
    expect(html).not.toContain("<link");   // nothing that needs the site's CSS or fonts
  });
  it("page error: message, try again and home, no error text", () => {
    const html = render(createElement(PageError, { error: boom, reset: () => {} }));
    expect(html).toContain("Something went wrong");
    expect(html).toContain("Try again");
    expect(html).toContain('href="/"');
    expect(html).not.toContain("neon.tech");
  });
  it("not-found page: says so, noindex, a link back", () => {
    const html = render(createElement(NotFound));
    expect(html).toContain("Page not found");
    expect(html).toContain('content="noindex"');
    expect(html).toContain('href="/"');
  });
});
