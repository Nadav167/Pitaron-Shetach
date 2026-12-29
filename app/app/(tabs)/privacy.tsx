import React, { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useLocale } from "@/context/LocaleContext";
import { useThemeColors } from "@/context/ThemeContext";
import { useResponsive } from "@/hooks/useResponsive";
import { useBottomClearance } from "@/hooks/useBottomClearance";
import { fonts, spacing, type ColorTokens } from "@/constants/theme";

const SECTIONS = [1, 2, 3, 4, 5, 6, 7, 8];

/**
 * Privacy policy, linked from the menu, About and the register form. The
 * copy is in the i18n files under `privacy`. Keep it true: whenever the app
 * starts storing or sending something new, change it there in both languages.
 */
export default function PrivacyScreen() {
  const { t, writingDirection } = useLocale();
  const colors = useThemeColors();
  const { isDesktop } = useResponsive();
  const clearance = useBottomClearance();
  const router = useRouter();
  const styles = useMemo(() => makeStyles(colors, writingDirection), [colors, writingDirection]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: clearance }, isDesktop && styles.contentDesktop]}
    >
      <Text style={styles.title} accessibilityRole="header">
        {t("privacy.title")}
      </Text>
      <Text style={styles.updated}>{t("privacy.updated")}</Text>
      {SECTIONS.map((n) => (
        <View key={n} style={styles.section}>
          <Text style={styles.heading} accessibilityRole="header">
            {t(`privacy.title${n}`)}
          </Text>
          <Text style={styles.body}>{t(`privacy.body${n}`)}</Text>
        </View>
      ))}
      <Text style={styles.link} accessibilityRole="link" onPress={() => router.push("/delete-account")}>
        {t("deleteAccount.title")}
      </Text>
    </ScrollView>
  );
}

function makeStyles(colors: ColorTokens, writingDirection: "rtl" | "ltr") {
  const text = { textAlign: writingDirection === "ltr" ? ("left" as const) : ("right" as const), writingDirection };
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.md },
    contentDesktop: { width: "100%", maxWidth: 800, marginHorizontal: "auto" },
    title: { fontFamily: fonts.display, fontSize: 28, color: colors.text, ...text },
    updated: { fontFamily: fonts.body, fontSize: 13, color: colors.textMuted, marginTop: spacing.xs, ...text },
    section: { marginTop: spacing.lg, gap: spacing.xs },
    heading: { fontFamily: fonts.displayBold, fontSize: 17, color: colors.text, ...text },
    body: { fontFamily: fonts.body, fontSize: 15.5, lineHeight: 24, color: colors.text, ...text },
    link: { fontFamily: fonts.bodyBold, fontSize: 15.5, color: colors.primary, marginTop: spacing.md, ...text },
  });
}
