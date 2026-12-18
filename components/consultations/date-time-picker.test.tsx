// @vitest-environment jsdom
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DateTimePicker, validatePickerValue } from "@/components/consultations/date-time-picker";
import { FormField } from "@/components/ui/form-field";
import { DEFAULT_SCHEDULING_POLICY, type SchedulingPolicy } from "@/lib/scheduling/policy";

const POLICY = DEFAULT_SCHEDULING_POLICY;

function Harness({
  initial = "",
  policy = POLICY,
  invalid = false,
}: {
  initial?: string;
  policy?: SchedulingPolicy;
  invalid?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <div>
      <FormField
        id="picker"
        label="Date and time"
        error={invalid ? "Choose a valid date and time." : undefined}
        hint="Times are in Melbourne."
      >
        {(fieldProps) => (
          <DateTimePicker
            {...fieldProps}
            value={value}
            onChange={setValue}
            policy={policy}
          />
        )}
      </FormField>
      <output data-testid="value">{value}</output>
    </div>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  // Saturday 1 June 2030, 10:00 am in Australia/Melbourne.
  vi.setSystemTime(new Date("2030-06-01T00:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function dayButton(day: number): HTMLButtonElement {
  const buttons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("button[data-day]"),
  );
  const match = buttons.find(
    (button) =>
      button.textContent?.trim() === String(day) &&
      !button.hasAttribute("data-outside"),
  );
  if (!match) throw new Error(`No calendar day button for ${day}`);
  return match;
}

describe("DateTimePicker", () => {
  it("shows a branded trigger with placeholder, aria wiring and zone-aware policy summary", () => {
    render(
      <FormField
        id="picker"
        label="Date and time"
        error="Choose a valid date and time."
        hint="Times are in Melbourne."
      >
        {(fieldProps) => (
          <DateTimePicker
            {...fieldProps}
            value=""
            onChange={() => {}}
            policy={POLICY}
          />
        )}
      </FormField>,
    );

    const trigger = screen.getByRole("button", {
      name: /date and time.*choose a date and time/i,
    });
    expect(trigger).toHaveAttribute("aria-invalid", "true");
    expect(trigger).toHaveAttribute("aria-describedby", "picker-error");
    expect(trigger).toHaveClass("h-12");
  });

  it("displays a committed value in the policy timezone with its abbreviation", () => {
    render(<Harness initial="2030-06-15T09:30" />);
    const trigger = screen.getByRole("button", { name: /9:30/ });
    expect(trigger).toHaveTextContent("Sat");
    expect(trigger).toHaveTextContent("June");
    expect(trigger).toHaveTextContent("AEST");
  });

  it("opens a shadcn calendar, disables unavailable days, lets the user choose a date and time, and emits localStart", () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: /choose a date and time/i }));
    expect(screen.getByRole("grid")).toBeInTheDocument();
    expect(dayButton(2)).toBeDisabled(); // Sunday is closed
    expect(dayButton(15)).toBeEnabled();

    fireEvent.click(dayButton(15));
    const timeGroup = screen.getByRole("group", { name: "Available times" });
    const nineAm = within(timeGroup).getByRole("button", { name: /9:00\s?am/i });
    fireEvent.click(nineAm);

    expect(screen.getByTestId("value")).toHaveTextContent("2030-06-15T09:00");
    const trigger = screen.getByRole("button", { name: /9:00\s?am/i });
    expect(trigger).toHaveTextContent("Sat, 15 June 2030");
    expect(trigger).toHaveTextContent("AEST");
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
  });

  it("filters out times inside the notice window when today is selected", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /choose a date and time/i }));
    fireEvent.click(dayButton(1));

    const timeGroup = screen.getByRole("group", { name: "Available times" });
    expect(within(timeGroup).getByRole("button", { name: /11:00\s?am/i })).toBeEnabled();
    expect(within(timeGroup).queryByRole("button", { name: /10:45\s?am/i })).toBeNull();
  });

  it("closes on Escape and clears a selection", () => {
    render(<Harness initial="2030-06-15T09:30" />);
    const trigger = screen.getByRole("button", { name: /9:30/ });
    fireEvent.click(trigger);
    expect(screen.getByRole("grid")).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("grid"), { key: "Escape" });
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    vi.runOnlyPendingTimers();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByTestId("value")).toHaveTextContent(/^$/);
  });

  it("has no axe violations while open", async () => {
    render(
      <main>
        <Harness />
      </main>,
    );
    fireEvent.click(screen.getByRole("button", { name: /choose a date and time/i }));
    expect(screen.getByRole("grid")).toBeInTheDocument();
    vi.useRealTimers();

    const results = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  }, 15_000);
});

describe("validatePickerValue", () => {
  const now = Date.parse("2030-06-01T00:00:00.000Z");

  it("validates empty, DST-gap, notice, horizon and open-hours values", () => {
    expect(validatePickerValue("", POLICY, now)).toBe("Choose a date and time.");
    expect(validatePickerValue("2030-06-01T10:30", POLICY, now)).toMatch(
      /at least 60 minutes/,
    );
    expect(validatePickerValue("2030-06-01T12:00", POLICY, now)).toBeNull();
    expect(validatePickerValue("2030-06-02T12:00", POLICY, now)).toMatch(
      /available/,
    );
    expect(validatePickerValue("2030-06-15T21:00", POLICY, now)).toMatch(
      /consultation hours/,
    );
    expect(validatePickerValue("2031-01-01T12:00", POLICY, now)).toMatch(
      /next 180 days/,
    );
    expect(
      validatePickerValue(
        "2030-10-06T02:30",
        { ...POLICY, maxHorizonDays: 200 },
        now,
      ),
    ).toMatch(/daylight saving/);
  });
});
