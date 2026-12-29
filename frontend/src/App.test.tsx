
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  act,
  screen,
  fireEvent,
  within,
  cleanup,
} from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import App from "./App";
import type { ConnectionStatus } from "./telemetry/useTelemetry";
import type { Telemetry } from "./telemetry/model";
import type { MapCenterCoordinates } from "./components/globe/mapCenterCoordinates";

const feed = vi.hoisted(() => ({
  status: "connecting" as ConnectionStatus,
  records: [] as Telemetry[],
  coordinatesCallback: undefined as ((coordinates: MapCenterCoordinates | null) => void) | undefined,
}));
vi.mock("./telemetry/useTelemetry", () => ({useTelemetry: () => feed}));

// Shell tests exercise navigation and menus, not WebGL rendering.
// Globe.test.tsx separately covers Cesium initialization and fallback behavior.
vi.mock("./components/globe/Globe", () => ({
  default: ({telemetry, onCoordinatesChange}: {telemetry: Telemetry[]; onCoordinatesChange: (coordinates: MapCenterCoordinates | null) => void}) => {
    feed.coordinatesCallback = onCoordinatesChange;
    return <div aria-label="Interactive 3D Earth" data-objects={telemetry.map(record => record.object_id).join(",")} />;
  },
}));

// Ensure each test starts with a clean DOM.
afterEach(() => {
  cleanup();
  feed.status = "connecting";
  feed.records = [];
});

describe("God's Eye Application", () => {
  it("renders the God's Eye title", () => {
    render(<App />);

    expect(
      screen.getByRole("heading", {
        name: "GOD'S EYE",
        level: 1,
      })
    ).toBeInTheDocument();
  });

  it("switches operational modes when clicked", () => {
    render(<App />);

    const desktopNav = screen.getByRole("navigation", {
      name: "Operational modes",
    });

    const exploreButton = within(desktopNav).getByRole("button", {
      name: "Explore",
    });

    const spaceButton = within(desktopNav).getByRole("button", {
      name: "Space",
    });

    expect(exploreButton).toHaveClass("mode-button-active");

    fireEvent.click(spaceButton);

    expect(spaceButton).toHaveClass("mode-button-active");
    expect(exploreButton).not.toHaveClass("mode-button-active");
  });

  it("opens and closes the Control Center", () => {
    render(<App />);

    const menuButton = screen.getByRole("button", {
      name: "Open application menu",
    });

    expect(menuButton).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(menuButton);

    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("CONTROL CENTER")).toBeInTheDocument();

    fireEvent.click(menuButton);

    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("CONTROL CENTER")).not.toBeInTheDocument();
  });

  it("closes the Control Center when Escape is pressed", () => {
    render(<App />);

    const menuButton = screen.getByRole("button", {
      name: "Open application menu",
    });

    fireEvent.click(menuButton);

    expect(screen.getByText("CONTROL CENTER")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByText("CONTROL CENTER")).not.toBeInTheDocument();
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
  });

  it("closes the Control Center when clicking outside", () => {
    render(<App />);

    const menuButton = screen.getByRole("button", {
      name: "Open application menu",
    });

    fireEvent.click(menuButton);

    expect(screen.getByText("CONTROL CENTER")).toBeInTheDocument();

    fireEvent.pointerDown(document.body);

    expect(screen.queryByText("CONTROL CENTER")).not.toBeInTheDocument();
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
  });

  it("updates mobile telemetry when switching modes", () => {
    render(<App />);

    const mobileNav = screen.getByRole("navigation", {
      name: "Mobile operational modes",
    });

    const telemetryPanel = screen.getByRole("complementary", {
      name: "Telemetry overview",
    });

    expect(
      within(telemetryPanel).getByText("Global situational overview")
    ).toBeInTheDocument();

    const flightsButton = within(mobileNav).getByRole("button", {
      name: "Flights",
    });

    fireEvent.click(flightsButton);

    expect(
      within(telemetryPanel).getByText("Aircraft tracking")
    ).toBeInTheDocument();

    expect(flightsButton).toHaveAttribute("aria-current", "page");
  });

  it("keeps desktop and mobile navigation synchronized", () => {
    render(<App />);

    const desktopNav = screen.getByRole("navigation", {
      name: "Operational modes",
    });

    const mobileNav = screen.getByRole("navigation", {
      name: "Mobile operational modes",
    });

    fireEvent.click(
      within(mobileNav).getByRole("button", { name: "Marine" })
    );

    expect(
      within(desktopNav).getByRole("button", { name: "Marine" })
    ).toHaveClass("mode-button-active");

    expect(
      within(mobileNav).getByRole("button", { name: "Marine" })
    ).toHaveAttribute("aria-current", "page");
  });
  it("shows actual feed status and forwards only fresh records matching the selected mode", () => {
    const sample: Telemetry = {
      object_id: "SAT-001", object_type: "satellite", timestamp: new Date().toISOString(),
      latitude: 43, longitude: -79, altitude_m: 550000, speed_mps: 7600, heading_deg: 90,
    };
    feed.records = [
      sample,
      {...sample, object_id: "AIR-001", object_type: "aircraft"},
      {...sample, object_id: "SHP-001", object_type: "ship"},
      {...sample, object_id: "SAT-002", timestamp: new Date(Date.now() - 60_000).toISOString()},
    ];
    feed.status = "online";
    const {rerender} = render(<App />);
    const globe = screen.getByLabelText("Interactive 3D Earth");
    const nav = screen.getByRole("navigation", {name: "Operational modes"});
    expect(globe).toHaveAttribute("data-objects", "");
    expect(screen.getByRole("status")).toHaveTextContent("SIMULATED · ONLINE");
    for (const [mode, object] of [["Space", "SAT-001"], ["Flights", "AIR-001"], ["Marine", "SHP-001"]]) {
      fireEvent.click(within(nav).getByRole("button", {name: mode}));
      expect(globe).toHaveAttribute("data-objects", object);
    }
    feed.records = [];
    feed.status = "reconnecting";
    rerender(<App />);
    expect(screen.getByRole("status")).toHaveTextContent("RECONNECTING");
    expect(globe).toHaveAttribute("data-objects", "");
  });
  it("updates the existing coordinate HUD and clears it when the view misses Earth", () => {
    render(<App />);
    const hud = screen.getByRole("group", {name: "Map center coordinates"});
    expect(hud).toHaveTextContent("--.----°");
    act(() => feed.coordinatesCallback?.({latitude: "20.0000°", longitude: "-30.0000°"}));
    expect(hud).toHaveTextContent("20.0000°");
    expect(hud).toHaveTextContent("-30.0000°");
    act(() => feed.coordinatesCallback?.(null));
    expect(hud).toHaveTextContent("---.----°");
  });
});
