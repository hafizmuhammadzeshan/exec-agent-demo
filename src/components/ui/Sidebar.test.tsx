import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Sidebar, type SidebarResize } from "./Sidebar";

afterEach(() => vi.useRealTimers());

function resizeProps(overrides: Partial<SidebarResize> = {}): SidebarResize {
  return {
    width: 232,
    min: 200,
    max: 400,
    collapseBelow: 140,
    onWidthChange: vi.fn(),
    onCollapsedChange: vi.fn(),
    onReset: vi.fn(),
    ...overrides,
  };
}

const aside = () => document.querySelector("aside") as HTMLElement;

describe("Sidebar toggle", () => {
  it("is an icon button beside the name that says what it will do", async () => {
    const onToggle = vi.fn();
    const { rerender } = render(<Sidebar onToggle={onToggle} />);
    const button = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button.closest(".pd-sidebar-head")).not.toBeNull();
    expect(button).not.toHaveTextContent(/\w/); // icon only, no word
    await userEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(<Sidebar onToggle={onToggle} collapsed />);
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("is not rendered without onToggle", () => {
    render(<Sidebar />);
    expect(screen.queryByRole("button", { name: /sidebar/i })).not.toBeInTheDocument();
  });
});

describe("tap empty space to expand", () => {
  it("expands a collapsed sidebar", async () => {
    const onToggle = vi.fn();
    render(<Sidebar collapsed onToggle={onToggle} />);
    await userEvent.click(aside());
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("does not fire when a nav item is clicked", async () => {
    const onToggle = vi.fn();
    render(<Sidebar collapsed onToggle={onToggle} />);
    await userEvent.click(screen.getByRole("link", { name: "Tasks" }));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("does nothing when the sidebar is already expanded", async () => {
    const onToggle = vi.fn();
    render(<Sidebar onToggle={onToggle} />);
    await userEvent.click(aside());
    expect(onToggle).not.toHaveBeenCalled();
  });
});

describe("hover to peek", () => {
  const hover = (type: "pointerEnter" | "pointerLeave") =>
    act(() => {
      fireEvent[type](aside(), { pointerType: "mouse" });
    });

  it("opens after a short delay when collapsed and closes shortly after leaving", () => {
    vi.useFakeTimers();
    render(<Sidebar collapsed onToggle={() => {}} />);
    hover("pointerEnter");
    expect(aside()).not.toHaveAttribute("data-peek");
    act(() => void vi.advanceTimersByTime(150));
    expect(aside()).toHaveAttribute("data-peek", "true");

    hover("pointerLeave");
    act(() => void vi.advanceTimersByTime(100));
    expect(aside()).toHaveAttribute("data-peek", "true"); // grace period, so a slip doesn't flicker
    act(() => void vi.advanceTimersByTime(150));
    expect(aside()).not.toHaveAttribute("data-peek");
  });

  it("does not open for a brief pass-over", () => {
    vi.useFakeTimers();
    render(<Sidebar collapsed onToggle={() => {}} />);
    hover("pointerEnter");
    act(() => void vi.advanceTimersByTime(50));
    hover("pointerLeave");
    act(() => void vi.advanceTimersByTime(500));
    expect(aside()).not.toHaveAttribute("data-peek");
  });

  it("never opens when the sidebar is expanded", () => {
    vi.useFakeTimers();
    render(<Sidebar onToggle={() => {}} />);
    hover("pointerEnter");
    act(() => void vi.advanceTimersByTime(500));
    expect(aside()).not.toHaveAttribute("data-peek");
  });

  it("ignores touch, which has no hover", () => {
    vi.useFakeTimers();
    render(<Sidebar collapsed onToggle={() => {}} />);
    act(() => {
      fireEvent.pointerEnter(aside(), { pointerType: "touch" });
    });
    act(() => void vi.advanceTimersByTime(500));
    expect(aside()).not.toHaveAttribute("data-peek");
  });
});

describe("resize handle", () => {
  it("is a labelled, focusable separator that reports its limits", () => {
    render(<Sidebar resize={resizeProps({ width: 300 })} />);
    const handle = screen.getByRole("separator", { name: "Resize sidebar" });
    expect(handle).toHaveAttribute("aria-valuemin", "200");
    expect(handle).toHaveAttribute("aria-valuemax", "400");
    expect(handle).toHaveAttribute("aria-valuenow", "300");
    expect(handle).toHaveAttribute("tabindex", "0");
  });

  it("the arrow keys resize in steps and never beyond the limits", async () => {
    const resize = resizeProps({ width: 392 });
    render(<Sidebar resize={resize} />);
    screen.getByRole("separator").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(resize.onWidthChange).toHaveBeenLastCalledWith(400); // 392 + 16, capped at max
    await userEvent.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    expect(resize.onWidthChange).toHaveBeenLastCalledWith(344); // 392 - 48
    await userEvent.keyboard("{Home}");
    expect(resize.onWidthChange).toHaveBeenLastCalledWith(200);
    await userEvent.keyboard("{End}");
    expect(resize.onWidthChange).toHaveBeenLastCalledWith(400);
  });

  it("ArrowLeft past the minimum collapses", async () => {
    const resize = resizeProps({ width: 208 });
    render(<Sidebar resize={resize} />);
    screen.getByRole("separator").focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(resize.onCollapsedChange).toHaveBeenLastCalledWith(true);
  });

  it("ArrowRight on a collapsed sidebar expands it to the saved width", async () => {
    const resize = resizeProps({ width: 280 });
    render(<Sidebar collapsed resize={resize} />);
    screen.getByRole("separator").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(resize.onCollapsedChange).toHaveBeenLastCalledWith(false);
    expect(resize.onWidthChange).toHaveBeenLastCalledWith(280);
  });

  it("Enter and double-click reset to the default", async () => {
    const resize = resizeProps();
    render(<Sidebar resize={resize} />);
    const handle = screen.getByRole("separator");
    handle.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.dblClick(handle);
    expect(resize.onReset).toHaveBeenCalledTimes(2);
  });

  it("is absent without resize props", () => {
    render(<Sidebar />);
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  });
});
