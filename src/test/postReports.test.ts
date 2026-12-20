import { describe, expect, it } from "vitest";
import { reportErrorMessage, reportProblem, reportReasonLabel, strikeLabel } from "@/lib/postReports";

describe("reports", () => {
  it("needs a reason, an email when signed out, and details for rights reasons", () => {
    expect(reportProblem({ reason: null, details: "", email: "", signedIn: true })).toBe("Pick a reason.");
    expect(reportProblem({ reason: "spam", details: "", email: "", signedIn: true })).toBeNull();
    expect(reportProblem({ reason: "spam", details: "", email: "", signedIn: false })).toBe("Add an email so we can reply.");
    expect(reportProblem({ reason: "spam", details: "", email: "me@x.co", signedIn: false })).toBeNull();
    expect(reportProblem({ reason: "copyright", details: "", email: "me@x.co", signedIn: false })).toMatch(/Tell us/);
    expect(reportProblem({ reason: "copyright", details: "My TikTok from June", email: "me@x.co", signedIn: false })).toBeNull();
    expect(reportProblem({ reason: "other", details: "x".repeat(1001), email: "", signedIn: true })).toMatch(/under/);
    expect(reportProblem({ reason: "spam", details: "", email: "nope", signedIn: true })).toBe("Check the email address.");
    expect(reportProblem({ reason: "spam", details: "", email: "nope", signedIn: false })).toBe("Check the email address.");
  });
  it("labels", () => {
    expect(reportReasonLabel("copyright")).toBe("It's my photo or video");
    expect(strikeLabel(0)).toBeNull();
    expect(strikeLabel(2)).toBe("2 posts hidden before");
  });
});

describe("report errors", () => {
  it("explains each refusal", () => {
    expect(reportErrorMessage({ code: "23505" })).toMatch(/already reported/);
    expect(reportErrorMessage({ code: "P0001", message: "Too many reports from this email today" })).toMatch(/tomorrow/);
    expect(reportErrorMessage({ code: "P0001", message: "This post already has many reports waiting" })).toMatch(/many reports/);
    expect(reportErrorMessage({ code: "42501", message: "x" })).toMatch(/Couldn't send/);
  });
});
