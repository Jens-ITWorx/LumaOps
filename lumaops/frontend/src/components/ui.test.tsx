import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "./ui";
import { renderApp } from "../test/render";
import { useI18n } from "../lib/i18n";

function LanguageFixture() {
  const { setLanguage } = useI18n();
  return <><StatusBadge status="degraded" /><button onClick={() => setLanguage("en")}>English</button></>;
}

describe("local component layer", () => {
  it("renders status accessibly and switches language", async () => {
    renderApp(<LanguageFixture />);
    expect(screen.getByText("Beperkt")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByText("Degraded")).toBeInTheDocument();
  });
});

