import React, { useState } from "react";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { useLocale } from "@/context/LocaleContext";
import { AuthError, AuthField, AuthScreen, AuthSubmit, AuthSwitch, accountErrorMessage } from "@/components/AuthForm";
import { deleteAccount } from "@/services/account";

/**
 * Permanently deletes the signed-in user's account, after they type their
 * password. Its address is also the public "how do I delete my account"
 * link the app stores ask for, so it explains itself when signed out.
 */
export default function DeleteAccountScreen() {
  const { t } = useLocale();
  const { status } = useAuth();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password);
      setDone(true);
    } catch (e) {
      setError(accountErrorMessage(t, e));
    } finally {
      setPassword("");
      setBusy(false);
    }
  };

  if (done || status !== "signedIn") {
    return (
      <AuthScreen title={t("deleteAccount.title")} subtitle={t(done ? "deleteAccount.done" : "deleteAccount.signedOut")}>
        <AuthSubmit
          label={t(done ? "deleteAccount.back" : "auth.submitLogin")}
          busy={status === "loading"}
          onPress={() => (done ? router.replace("/") : router.push("/login"))}
        />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title={t("deleteAccount.title")} subtitle={t("deleteAccount.subtitle")}>
      <AuthField
        label={t("auth.password")}
        value={password}
        onChangeText={setPassword}
        ltr
        password
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
      />
      <AuthError message={error} />
      <AuthSubmit label={t("deleteAccount.submit")} busy={busy} onPress={submit} />
      <AuthSwitch prompt={t("deleteAccount.cancel")} action={t("deleteAccount.back")} onPress={() => router.replace("/")} />
    </AuthScreen>
  );
}
