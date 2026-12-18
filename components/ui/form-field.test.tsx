// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";

describe("FormField", () => {
  it("wires label, hint and error ids with aria attributes", () => {
    const { rerender } = render(
      <FormField id="email" label="Email address" hint="Use your student email.">
        {(props) => <Input {...props} />}
      </FormField>,
    );

    const input = screen.getByLabelText("Email address");
    expect(input).toHaveAttribute("aria-invalid", "false");
    expect(input).toHaveAttribute("aria-describedby", "email-hint");
    expect(screen.getByText("Use your student email.")).toHaveAttribute(
      "id",
      "email-hint",
    );

    rerender(
      <FormField
        id="email"
        label="Email address"
        error="Enter a valid email address."
        hint="Use your student email."
      >
        {(props) => <Input {...props} />}
      </FormField>,
    );

    const invalidInput = screen.getByLabelText("Email address");
    expect(invalidInput).toHaveAttribute("aria-invalid", "true");
    expect(invalidInput).toHaveAttribute("aria-describedby", "email-error");
    expect(screen.getByText("Enter a valid email address.")).toHaveAttribute(
      "id",
      "email-error",
    );
    expect(screen.queryByText("Use your student email.")).not.toBeInTheDocument();
  });
});
