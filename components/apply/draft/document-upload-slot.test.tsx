/** @vitest-environment jsdom */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { CustomerI18nProvider } from "@/components/client/customer-i18n-provider";
import { getCustomerMessages, getEnglishCustomerMessages } from "@/lib/i18n/load-customer-catalog";
import { DocumentUploadSlot } from "./document-upload-slot";
import type { PublicDocument } from "./types";

const en = getEnglishCustomerMessages();
const ar = getCustomerMessages("ar");

const wrap = (ui: ReactElement) =>
  render(
    <CustomerI18nProvider locale="en" messages={en} fallback={en}>
      {ui}
    </CustomerI18nProvider>,
  );

const doc: PublicDocument = {
  id: "doc-1",
  documentType: "passport_copy",
  status: "uploaded_temp",
  contentType: "image/jpeg",
  byteLength: 12,
  originalFilename: "a.jpg",
  sha256: "abc",
  createdAt: "2026-10-07T00:00:00.000Z",
};

describe("DocumentUploadSlot", () => {
  it("renders an inline alert with retry and replaces the Uploaded badge after failure", () => {
    const onUpload = vi.fn();
    wrap(
      <DocumentUploadSlot
        label="Passport (bio page)"
        description="JPEG"
        currentDoc={doc}
        docType="passport_copy"
        applicationId="app-1"
        uploading={false}
        uploadPercent={null}
        lastError={{ code: "CORRUPT_IMAGE" }}
        showCaptureGuidance
        onUpload={onUpload}
        onCancelUpload={() => undefined}
      />,
    );

    const alerts = screen.getAllByRole("alert");
    const assertive = alerts.find((node) => node.getAttribute("aria-live") === "assertive");
    expect(assertive).toBeTruthy();
    expect(assertive?.textContent).toMatch(/couldn't read/i);
    const inline = alerts.find((node) => node.className.includes("lg:hidden"));
    expect(inline?.textContent).toMatch(/couldn't read/i);
    expect(screen.getByText(/Previous file kept/i)).toBeInTheDocument();
    expect(screen.queryByText(/^Uploaded$/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onUpload).not.toHaveBeenCalled();
  });

  it("retries with the same File after a failed choose-file attempt", () => {
    const onUpload = vi.fn();
    const { rerender } = wrap(
      <DocumentUploadSlot
        label="Passport (bio page)"
        description="JPEG"
        currentDoc={null}
        docType="passport_copy"
        applicationId="app-1"
        uploading={false}
        uploadPercent={null}
        lastError={null}
        onUpload={onUpload}
        onCancelUpload={() => undefined}
      />,
    );

    const file = new File(["abc"], "shot.jpg", { type: "image/jpeg" });
    const input = document.getElementById("file-passport_copy") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    expect(onUpload).toHaveBeenCalledWith(file, "file");

    rerender(
      <CustomerI18nProvider locale="en" messages={en} fallback={en}>
        <DocumentUploadSlot
          label="Passport (bio page)"
          description="JPEG"
          currentDoc={null}
          docType="passport_copy"
          applicationId="app-1"
          uploading={false}
          uploadPercent={null}
          lastError={{ code: "NETWORK" }}
          onUpload={onUpload}
          onCancelUpload={() => undefined}
        />
      </CustomerI18nProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onUpload).toHaveBeenNthCalledWith(2, file, "file");
  });

  it("shows percent progress and a cancel control while uploading", () => {
    const onCancel = vi.fn();
    const { container } = wrap(
      <DocumentUploadSlot
        label="Passport (bio page)"
        description="JPEG"
        currentDoc={null}
        docType="passport_copy"
        applicationId="app-1"
        uploading
        uploadPercent={42}
        lastError={null}
        onUpload={() => undefined}
        onCancelUpload={onCancel}
      />,
    );

    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "42");
    expect(screen.getByText(/42%/)).toBeInTheDocument();
    expect(container.querySelector(".animate-spin")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("shows no file selected when the picker closes without a file", () => {
    wrap(
      <DocumentUploadSlot
        label="Passport (bio page)"
        description="JPEG"
        currentDoc={null}
        docType="passport_copy"
        applicationId="app-1"
        uploading={false}
        uploadPercent={null}
        lastError={null}
        onUpload={() => undefined}
        onCancelUpload={() => undefined}
      />,
    );
    const input = document.getElementById("file-passport_copy") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    const alert = screen.getByTestId("no-file-selected");
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert).toHaveTextContent("No file. Try again.");
    expect(alert.querySelector("svg")).toBeTruthy();
  });

  it("confirms a successful upload with the file name and a thumbnail", () => {
    wrap(
      <DocumentUploadSlot
        label="Personal photo"
        description="JPEG"
        currentDoc={{ ...doc, documentType: "personal_photo", originalFilename: "portrait.jpg" }}
        docType="personal_photo"
        applicationId="app-1"
        uploading={false}
        uploadPercent={null}
        lastError={null}
        showPhotoGuidance
        onUpload={() => undefined}
        onCancelUpload={() => undefined}
      />,
    );
    const confirmation = screen.getByTestId("upload-confirmation");
    expect(confirmation).toHaveTextContent("Uploaded portrait.jpg");
    expect(confirmation).toHaveClass("sr-only");
    expect(confirmation).toHaveAttribute("role", "status");
    expect(screen.getByText(/^Uploaded$/)).toBeInTheDocument();
    expect(screen.getByTestId("upload-thumb")).toBeInTheDocument();
    const photoNote = screen.getByText("You can add this photo after payment.");
    expect(photoNote.className).toContain("hidden");
    expect(photoNote.className).toContain("max-width:1024px");
  });

  it("names type, size, network, and server when a replacement upload fails", () => {
    const liveAlerts = (width: "narrow" | "wide") =>
      screen.getAllByRole("alert").filter((node) => {
        const classes = node.className.split(/\s+/);
        const hiddenNarrow = classes.includes("max-lg:hidden");
        const hiddenWide = classes.includes("lg:hidden");
        return width === "narrow" ? !hiddenNarrow : !hiddenWide;
      });
    const expectOneReason = (reason: string) => {
      for (const width of ["narrow", "wide"] as const) {
        const live = liveAlerts(width);
        expect(live).toHaveLength(1);
        expect(live[0]).toHaveTextContent(reason);
      }
      const kept =
        screen.queryByText("Previous file kept — new upload failed") ??
        screen.getByText("تم الإبقاء على الملف السابق — فشل الرفع الجديد");
      expect(kept).not.toHaveAttribute("role");
      expect(kept.closest("[role='alert']")).toBeNull();
      expect(kept.textContent).not.toContain(reason);
    };
    const cases = [
      ["UNSUPPORTED_TYPE", "Use a JPEG, PNG, HEIC photo, or a single-page PDF."],
      ["FILE_TOO_LARGE", "File exceeds 8MB limit."],
      ["NETWORK", "Upload failed. Check your connection and try again."],
      ["UPLOAD_FAILED", "Upload failed. Please try again."],
    ] as const;
    for (const [code, reason] of cases) {
      const view = wrap(
        <DocumentUploadSlot
          label="Personal photo"
          description="JPEG"
          currentDoc={{ ...doc, documentType: "personal_photo" }}
          docType="personal_photo"
          applicationId="app-1"
          uploading={false}
          uploadPercent={null}
          lastError={{ code }}
          onUpload={() => undefined}
          onCancelUpload={() => undefined}
        />,
      );
      expectOneReason(reason);
      view.unmount();
    }

    const passport = wrap(
      <DocumentUploadSlot
        label="Passport (bio page)"
        description="JPEG"
        currentDoc={doc}
        docType="passport_copy"
        applicationId="app-1"
        uploading={false}
        uploadPercent={null}
        lastError={{ code: "NETWORK" }}
        onUpload={() => undefined}
        onCancelUpload={() => undefined}
      />,
    );
    expectOneReason("Upload failed. Check your connection and try again.");
    expect(liveAlerts("narrow")[0].className).toContain("lg:hidden");
    expect(liveAlerts("wide")[0].className).toContain("max-lg:hidden");
    passport.unmount();

    render(
      <CustomerI18nProvider locale="ar" messages={ar} fallback={en}>
        <DocumentUploadSlot
          label="صورة شخصية"
          description="JPEG"
          currentDoc={{ ...doc, documentType: "personal_photo" }}
          docType="personal_photo"
          applicationId="app-1"
          uploading={false}
          uploadPercent={null}
          lastError={{ code: "NETWORK" }}
          onUpload={() => undefined}
          onCancelUpload={() => undefined}
        />
      </CustomerI18nProvider>,
    );
    expectOneReason("فشل الرفع. تحقق من الاتصال ثم أعد المحاولة.");
  });

  it("uses full-width 44px-tall actions and masks the passport example", () => {
    const { container } = wrap(
      <DocumentUploadSlot
        label="Passport (bio page)"
        description="JPEG"
        currentDoc={doc}
        docType="passport_copy"
        applicationId="app-1"
        uploading={false}
        uploadPercent={null}
        lastError={null}
        showCaptureGuidance
        addLater={false}
        onUpload={() => undefined}
        onCancelUpload={() => undefined}
      />,
    );

    const takePhoto = screen.getByRole("button", { name: /Take a photo/i });
    const choose = screen.getByRole("button", { name: /Choose a file/i });
    expect(takePhoto.className).toMatch(/min-h-11/);
    expect(takePhoto.className).toMatch(/w-full/);
    expect(takePhoto.className).toMatch(/bg-secondary/);
    expect(choose.className).toMatch(/min-h-11/);
    const specimen = screen.getByRole("img", { name: /fake passport/i });
    expect(specimen).toHaveAttribute("data-clarity-mask", "true");
    expect(specimen).toHaveAttribute("src", "/visa-processing/apply/passport-bio-specimen.svg");
    expect(container.querySelector('[class*="scroll-mt"]')).toHaveAttribute("data-clarity-mask", "true");
  });

  it("shows a passport OCR notice in the slot and not as a duplicate upload error", () => {
    wrap(
      <DocumentUploadSlot
        label="Passport (bio page)"
        description="JPEG"
        currentDoc={doc}
        docType="passport_copy"
        applicationId="app-1"
        uploading={false}
        uploadPercent={null}
        lastError={null}
        showCaptureGuidance
        ocrNotice="We couldn't read everything. Please enter the remaining details manually."
        onUpload={() => undefined}
        onCancelUpload={() => undefined}
      />,
    );

    const notices = screen.getAllByText(/couldn't read everything/i);
    expect(notices).toHaveLength(1);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/couldn't read everything/i);
    expect(alert).toHaveClass("text-destructive");
  });

  it("replaces the reading line with an extract error below lg and keeps that line for desktop", () => {
    wrap(
      <DocumentUploadSlot
        label="Passport (bio page)"
        description="JPEG"
        currentDoc={doc}
        docType="passport_copy"
        applicationId="app-1"
        uploading={false}
        uploadPercent={null}
        lastError={null}
        ocrNotice="Reading your passport…"
        ocrNoticeTone="status"
        extractError="Invalid JSON response"
        onUpload={() => undefined}
        onCancelUpload={() => undefined}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't read your passport. Upload a clearer photo of the bio page.");
    expect(alert.className).toMatch(/lg:hidden/);
    const reading = screen.getAllByRole("status").find((node) => node.textContent?.includes("Reading your passport"));
    expect(reading).toBeTruthy();
    expect(reading).toHaveTextContent("Reading your passport…");
    expect(reading.className).toMatch(/max-lg:hidden/);
  });

  it("shows a complete OCR read with a check, not the red warning", () => {
    wrap(
      <DocumentUploadSlot
        label="Passport (bio page)"
        description="JPEG"
        currentDoc={doc}
        docType="passport_copy"
        applicationId="app-1"
        uploading={false}
        uploadPercent={null}
        lastError={null}
        ocrNotice="Details filled in — please check they are correct."
        ocrNoticeTone="success"
        onUpload={() => undefined}
        onCancelUpload={() => undefined}
      />,
    );

    const status = screen.getAllByRole("status").find((node) => /details filled in/i.test(node.textContent ?? ""));
    expect(status).toBeTruthy();
    expect(status).toHaveTextContent(/details filled in/i);
    expect(status).toHaveClass("text-foreground");
    expect(status).not.toHaveClass("text-success");
    expect(status).not.toHaveClass("text-destructive");
    expect(status.querySelector("svg")).toHaveClass("text-success");
  });
});
