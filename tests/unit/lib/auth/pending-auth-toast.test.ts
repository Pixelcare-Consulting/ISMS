import { pendingAuthToastMessage } from "@/lib/auth/pending-auth-toast";

describe("pendingAuthToastMessage", () => {
  it("shows the welcome toast once the app opens", () => {
    expect(
      pendingAuthToastMessage({ kind: "welcome", name: "Rani" }, "/dashboard"),
    ).toBe("Welcome back, Rani");
  });

  it("drops the welcome toast when the sign-in bounced back to the login page", () => {
    expect(
      pendingAuthToastMessage({ kind: "welcome", name: "Rani" }, "/login"),
    ).toBeNull();
    expect(pendingAuthToastMessage({ kind: "welcome" }, "/login/")).toBeNull();
  });

  it("still shows the signed-out toast on the login page", () => {
    expect(pendingAuthToastMessage({ kind: "signed-out" }, "/login")).toBe(
      "You have signed out",
    );
  });
});
