import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Brand,
  BrandProvider,
  CaptureItem,
  EmptyState,
  HoldToConfirm,
  LOADING_WORDS,
  LoadingWord,
  Section,
  SegmentedControl,
  StatGrid,
  TaskRow,
  useBrand,
} from "./index";

afterEach(() => vi.useRealTimers());

function Name() {
  return <span data-testid="name">{useBrand().ownerName}</span>;
}

describe("BrandProvider / useBrand", () => {
  it("shows the owner everywhere it is read", () => {
    render(
      <BrandProvider ownerName="Priya Nair">
        <Brand />
        <Name />
      </BrandProvider>,
    );
    expect(screen.getAllByText("Priya Nair")).toHaveLength(2);
    expect(screen.getByText("PN")).toBeInTheDocument();
  });

  it("falls back without crashing when there is no owner", () => {
    render(
      <BrandProvider ownerName="">
        <Brand />
      </BrandProvider>,
    );
    expect(screen.getByText("Your dashboard")).toBeInTheDocument();
    expect(screen.getByText("·")).toBeInTheDocument();
  });
});

describe("TaskRow", () => {
  it("toggles and reports the new state", async () => {
    const onToggle = vi.fn();
    render(<TaskRow title="Pay invoice" onToggle={onToggle} />);
    const box = screen.getByRole("checkbox", { name: "Complete Pay invoice" });
    expect(box).toHaveAttribute("aria-checked", "false");
    await userEvent.click(box);
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(box).toHaveAttribute("aria-checked", "true");
  });

  it("is controlled when done and onToggle are both given", async () => {
    render(<TaskRow title="Pay invoice" done={false} onToggle={() => {}} />);
    const box = screen.getByRole("checkbox");
    await userEvent.click(box);
    expect(box).toHaveAttribute("aria-checked", "false");
  });

  it("marks overdue dates and tags the life area with its word", () => {
    render(<TaskRow title="T" focus="work" due="Due 6 May" overdue />);
    expect(screen.getByText("Work")).toBeInTheDocument();
    expect(screen.getByText("Due 6 May")).toHaveClass("pd-overdue");
  });
});

describe("SegmentedControl", () => {
  it("selects with the arrow keys and wraps around", async () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl label="View" options={["List", "Board", "Done"]} onChange={onChange} />,
    );
    screen.getByRole("radio", { name: "List" }).focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(onChange).toHaveBeenLastCalledWith("Done");
    const done = screen.getByRole("radio", { name: "Done" });
    expect(done).toHaveAttribute("aria-checked", "true");
    expect(done).toHaveFocus();
  });
});

describe("Section", () => {
  it("collapses and shows an accent badge only for non-zero counts", async () => {
    const { rerender } = render(
      <Section title="Needs you" count={2}>
        <p>content</p>
      </Section>,
    );
    expect(screen.getByText("2")).toHaveClass("pd-badge-accent");
    await userEvent.click(screen.getByRole("button", { name: /needs you/i }));
    expect(screen.queryByText("content")).not.toBeInTheDocument();
    rerender(<Section title="Needs you" count={0} />);
    expect(screen.getByText("0")).not.toHaveClass("pd-badge-accent");
  });
});

describe("StatGrid", () => {
  it("renders a dash for a missing value", () => {
    render(
      <StatGrid
        items={[
          { label: "Money", value: null },
          { label: "Goals", value: 2 },
        ]}
      />,
    );
    expect(screen.getByText("—")).toHaveClass("empty");
    expect(screen.getByText("2")).not.toHaveClass("empty");
  });
});

describe("CaptureItem", () => {
  it("maps unlabelled to the outline tag and unknown tags to neutral", () => {
    render(
      <CaptureItem
        text="x"
        tags={["unlabelled", "whatever", { label: "Approved", tone: "success" }]}
      />,
    );
    expect(screen.getByText("unlabelled")).toHaveClass("pd-tag-outline");
    expect(screen.getByText("whatever")).toHaveClass("pd-tag-neutral");
    expect(screen.getByText("Approved")).toHaveClass("pd-tag-success");
  });
});

describe("EmptyState", () => {
  it("offers the next step", async () => {
    const onAction = vi.fn();
    render(<EmptyState title="Gmail isn't connected" action="Connect Gmail" onAction={onAction} />);
    await userEvent.click(screen.getByRole("button", { name: "Connect Gmail" }));
    expect(onAction).toHaveBeenCalled();
  });
});

describe("HoldToConfirm", () => {
  it("fires only after the full hold", () => {
    vi.useFakeTimers();
    const onConfirm = vi.fn();
    render(
      <HoldToConfirm duration={1000} onConfirm={onConfirm}>
        Hold to lock
      </HoldToConfirm>,
    );
    const button = screen.getByRole("button", { name: /hold to lock/i });

    act(() => {
      button.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      vi.advanceTimersByTime(600);
      button.dispatchEvent(new Event("pointerup", { bubbles: true }));
      vi.advanceTimersByTime(1000);
    });
    expect(onConfirm).not.toHaveBeenCalled();

    act(() => {
      button.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      vi.advanceTimersByTime(1000);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe("LoadingWord", () => {
  afterEach(() => vi.restoreAllMocks());

  it("moves on to the next word as time passes, and stays out of the accessibility tree", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { container } = render(<LoadingWord />);
    const shown = () => container.querySelector(".pd-loading-word");
    expect(shown()).toHaveTextContent(`${LOADING_WORDS[0]}…`);
    expect(shown()).toHaveAttribute("aria-hidden", "true");
    act(() => void vi.advanceTimersByTime(1800));
    expect(shown()).toHaveTextContent(`${LOADING_WORDS[1]}…`);
  });

  it("starts each loader on its own word", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    // start, step for the first loader, then start, step for the second
    const random = vi.spyOn(Math, "random");
    [0, 0, 0.5, 0].forEach((v) => random.mockReturnValueOnce(v));
    const { container } = render(
      <>
        <LoadingWord />
        <LoadingWord />
      </>,
    );
    const [a, b] = [...container.querySelectorAll(".pd-loading-word")].map((el) => el.textContent);
    expect(a).toBe(`${LOADING_WORDS[0]}…`);
    expect(b).toBe(`${LOADING_WORDS[5]}…`);
  });
});
