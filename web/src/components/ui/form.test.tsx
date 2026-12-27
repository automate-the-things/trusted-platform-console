import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { afterEach, describe, expect, it } from "vitest";

import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "./form";

interface Values {
  hostname: string;
}

function HostnameForm({ onValid }: { onValid?: (v: Values) => void }) {
  const form = useForm<Values>({ defaultValues: { hostname: "" } });
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => onValid?.(v))}>
        <FormField
          control={form.control}
          name="hostname"
          rules={{ required: "Enter a hostname" }}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Hostname</FormLabel>
              <FormControl>
                <input {...field} />
              </FormControl>
              <FormDescription>The name the device answers to</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <button type="submit">Save</button>
      </form>
    </Form>
  );
}

afterEach(() => {
  cleanup();
});

describe("Form", () => {
  it("ties the label and the description to their field", () => {
    render(<HostnameForm />);

    const field = screen.getByLabelText("Hostname");
    expect(field.tagName).toBe("INPUT");
    expect(field.getAttribute("aria-invalid")).toBe("false");
    expect(screen.getByRole("textbox", { description: "The name the device answers to" })).toBe(field);
  });

  it("shows the error message and links it to the field", async () => {
    render(<HostnameForm />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    const field = screen.getByLabelText("Hostname");
    expect(screen.getByText("Enter a hostname")).toBeTruthy();
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("textbox", { description: "The name the device answers to Enter a hostname" })).toBe(field);
  });

  it("clears the error once the field is valid and submits the value", async () => {
    const sent: Values[] = [];
    render(<HostnameForm onValid={(v) => sent.push(v)} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    fireEvent.change(screen.getByLabelText("Hostname"), { target: { value: "edge-1" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    expect(screen.queryByText("Enter a hostname")).toBeNull();
    expect(screen.getByLabelText("Hostname").getAttribute("aria-invalid")).toBe("false");
    expect(sent).toEqual([{ hostname: "edge-1" }]);
  });
});
