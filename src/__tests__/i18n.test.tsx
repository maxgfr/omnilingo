import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { useTranslation } from "react-i18next";
import "../i18n";

function Probe() {
  const { t } = useTranslation();
  return (
    <>
      <p>{t("settings.modelsAvailable", { count: 3 })}</p>
      <p>{t("settings.updateDescription", { version: "<1/2>" })}</p>
    </>
  );
}

// The other tests replace react-i18next with a mock: this one runs the real libraries.
describe("i18n", () => {
  it("renders the English strings through react-i18next, values unescaped", () => {
    render(<Probe />);
    expect(screen.getByText("3 models available")).toBeTruthy();
    expect(screen.getByText("Version <1/2> is available")).toBeTruthy();
  });
});
