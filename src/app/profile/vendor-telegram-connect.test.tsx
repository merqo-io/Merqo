// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const {
  mintVendorTelegramConnectToken,
  disconnectVendorTelegram,
  sendVendorTelegramTest,
  refresh,
  toastError,
} = vi.hoisted(() => ({
  mintVendorTelegramConnectToken: vi.fn(),
  disconnectVendorTelegram: vi.fn(),
  sendVendorTelegramTest: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("./vendor-telegram-actions", () => ({
  mintVendorTelegramConnectToken,
  disconnectVendorTelegram,
  sendVendorTelegramTest,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));

import { VendorTelegramConnect } from "./vendor-telegram-connect";

// The kit asks for confirmation before disconnecting; tap through it by touch.
async function confirmDisconnect() {
  const user = userEvent.setup();
  await user.pointer({
    keys: "[TouchA]",
    target: screen.getByRole("button", { name: /disconnect/i }),
  });
  const dialog = await screen.findByRole("alertdialog");
  await user.pointer({
    keys: "[TouchA]",
    target: within(dialog).getByRole("button", { name: "Disconnect" }),
  });
}

describe("VendorTelegramConnect", () => {
  beforeEach(() => vi.clearAllMocks());

  it("disconnected: connecting opens a pop-up with the QR code and deep link", async () => {
    mintVendorTelegramConnectToken.mockResolvedValue({
      success: true,
      deepLink: "https://t.me/MerqoNotifyBot?start=abc123",
      qrSvgMarkup: "<svg data-testid='qr' />",
    });
    render(<VendorTelegramConnect connected={false} />);

    fireEvent.click(screen.getByRole("button", { name: /connect telegram/i }));

    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByRole("img", {
        name: /telegram connect qr code/i,
      }),
    ).toHaveAttribute("src", expect.stringContaining("data:image/svg+xml"));
    expect(dialog).toHaveTextContent("30 minutes");
    expect(
      within(dialog).getByRole("link", { name: "Open Telegram" }),
    ).toHaveAttribute("href", "https://t.me/MerqoNotifyBot?start=abc123");
  });

  it("link made: checking the connection refreshes, then says not connected", async () => {
    mintVendorTelegramConnectToken.mockResolvedValue({
      success: true,
      deepLink: "https://t.me/MerqoNotifyBot?start=abc123",
      qrSvgMarkup: "<svg />",
    });
    const { rerender } = render(<VendorTelegramConnect connected={false} />);
    fireEvent.click(screen.getByRole("button", { name: /connect telegram/i }));

    fireEvent.click(
      await screen.findByRole("button", { name: "Check connection" }),
    );

    expect(await screen.findByText(/not connected yet/i)).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);

    rerender(<VendorTelegramConnect connected={true} />);

    expect(
      screen.getByRole("heading", { name: "Telegram alerts" }),
    ).toHaveFocus();
  });

  it("disconnected: a mint failure toasts a plain error, renders no link", async () => {
    mintVendorTelegramConnectToken.mockResolvedValue({
      success: false,
      error: "Telegram isn't set up yet",
    });
    render(<VendorTelegramConnect connected={false} />);

    fireEvent.click(screen.getByRole("button", { name: /connect telegram/i }));

    await waitFor(() => {
      expect(toastError).toHaveBeenCalledWith(
        "Could not create a Telegram link. Try again.",
      );
    });
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("connected: the dialog says the vendor's own alerts stop", async () => {
    const user = userEvent.setup();
    render(<VendorTelegramConnect connected={true} />);

    await user.click(screen.getByRole("button", { name: /disconnect/i }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "You stop getting alerts about your shop on Telegram. You can connect again later.",
    );
    expect(dialog).not.toHaveTextContent("Customers stop");
  });

  it("connected: disconnecting calls the action and refreshes on success", async () => {
    disconnectVendorTelegram.mockResolvedValue({ success: true });
    render(<VendorTelegramConnect connected={true} />);

    await confirmDisconnect();

    await waitFor(() => {
      expect(disconnectVendorTelegram).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalled();
    });
  });

  it("connected: a disconnect failure toasts a plain error without refreshing", async () => {
    disconnectVendorTelegram.mockResolvedValue({
      success: false,
      error: "Could not disconnect Telegram",
    });
    render(<VendorTelegramConnect connected={true} />);

    await confirmDisconnect();

    await waitFor(() => {
      expect(toastError).toHaveBeenCalledWith(
        "Could not disconnect Telegram. Try again.",
      );
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("send test", () => {
  const press = async (name: string) => {
    const user = userEvent.setup();
    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("button", { name }),
    });
  };

  beforeEach(() => vi.clearAllMocks());

  it("is not offered while not connected", () => {
    render(<VendorTelegramConnect connected={false} />);
    expect(
      screen.queryByRole("button", { name: "Send test" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("disables itself while sending, then says it was sent", async () => {
    let finish: (value: unknown) => void = () => {};
    sendVendorTelegramTest.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<VendorTelegramConnect connected={true} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    await press("Send test");
    expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();
    finish({ success: true, result: "sent" });

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Test message sent. Check Telegram.",
      ),
    );
    // The text lands a render before the transition stops being pending.
    expect(
      await screen.findByRole("button", { name: "Send test" }),
    ).toBeEnabled();
  });

  it.each([
    [
      { success: true, result: "not_linked" },
      "Telegram is not connected, so no test message was sent.",
    ],
    [
      { success: true, result: "failed" },
      "Could not confirm the test message was sent. Check Telegram before trying again.",
    ],
    [{ success: false, error: "Too many." }, "Too many."],
    [
      null,
      "Could not confirm the test message was sent. Check Telegram before trying again.",
    ],
  ])("reports %o", async (outcome, text) => {
    if (outcome) sendVendorTelegramTest.mockResolvedValue(outcome);
    else sendVendorTelegramTest.mockRejectedValue(new Error("offline"));
    render(<VendorTelegramConnect connected={true} />);

    await press("Send test");

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(text),
    );
  });

  it("says how to recover when a send is rejected", async () => {
    sendVendorTelegramTest.mockResolvedValue({
      success: true,
      result: "rejected",
    });
    render(<VendorTelegramConnect connected={true} />);

    await press("Send test");

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Could not confirm the test message was sent. Check Telegram. If you blocked the bot, unblock it, or disconnect and connect again.",
      ),
    );
  });

  it("re-reads the connection on not_linked and keeps the reason", async () => {
    sendVendorTelegramTest.mockResolvedValue({
      success: true,
      result: "not_linked",
    });
    const { rerender } = render(<VendorTelegramConnect connected={true} />);

    await press("Send test");
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    rerender(<VendorTelegramConnect connected={false} />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Telegram is not connected, so no test message was sent.",
    );
  });

  it("drops an old reason when the vendor starts connecting", async () => {
    sendVendorTelegramTest.mockResolvedValue({
      success: true,
      result: "not_linked",
    });
    mintVendorTelegramConnectToken.mockResolvedValue({
      success: false,
      error: "nope",
    });
    const { rerender } = render(<VendorTelegramConnect connected={true} />);
    await press("Send test");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    rerender(<VendorTelegramConnect connected={false} />);

    await press("Connect Telegram");

    await waitFor(() =>
      expect(screen.queryByRole("status")).not.toBeInTheDocument(),
    );
  });

  it("clears the result on disconnect", async () => {
    sendVendorTelegramTest.mockResolvedValue({ success: true, result: "sent" });
    disconnectVendorTelegram.mockResolvedValue({ success: true });
    render(<VendorTelegramConnect connected={true} />);
    await press("Send test");
    await waitFor(() =>
      expect(screen.getByRole("status")).not.toBeEmptyDOMElement(),
    );

    await confirmDisconnect();

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByRole("status")).toBeEmptyDOMElement(),
    );
  });
});
