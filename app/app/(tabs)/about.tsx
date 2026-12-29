import React, { useMemo } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import { useRouter } from "expo-router";
import { useLocale } from "@/context/LocaleContext";
import { useThemeColors } from "@/context/ThemeContext";
import { useResponsive } from "@/hooks/useResponsive";
import { useBottomClearance } from "@/hooks/useBottomClearance";
import { CONTACT_EMAIL, ISSUES_URL } from "@/constants/contact";
import { fonts, radius, spacing, type ColorTokens } from "@/constants/theme";

const SECTIONS = [
  { title: "about.whatTitle", paragraphs: ["about.whatBody"] },
  { title: "about.accuracyTitle", paragraphs: ["about.accuracyBody", "about.independent"] },
];

/** What the licences of the data and photos ask us to link to. */
const CREDIT_LINKS = [
  { key: "about.osmLink", url: "https://www.openstreetmap.org/copyright" },
  { key: "about.dataLink", url: "https://github.com/Nadav167/Pitaron-Shetach/blob/main/app/assets/data/campsites.json" },
  { key: "about.ccLink", url: "https://creativecommons.org/licenses/by-sa/4.0/" },
];

/**
 * About page: what the site is, how far to trust its data, and how to get
 * in touch. Reached from the "About" link in the desktop nav and the info
 * button in the mobile header. It sits in the (tabs) group, so it gets the
 * same top bar as the other pages. All copy lives in the i18n dictionaries
 * under `about`.
 */
export default function AboutScreen() {
  const { t, writingDirection } = useLocale();
  const colors = useThemeColors();
  const router = useRouter();
  const { isDesktop } = useResponsive();
  const clearance = useBottomClearance();
  const styles = useMemo(() => makeStyles(colors, writingDirection), [colors, writingDirection]);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }, isDesktop && styles.contentDesktop]}>
        <Text variant="titleMedium" style={styles.pageTitle}>
          {t("about.title")}
        </Text>
        <Text style={styles.brand}>{t("common.appName")}</Text>
        <Text variant="bodyMedium" style={styles.slogan}>
          {t("common.slogan")}
        </Text>

        {SECTIONS.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              {t(section.title)}
            </Text>
            {section.paragraphs.map((key) => (
              <Text key={key} variant="bodyMedium" style={styles.paragraph}>
                {t(key)}
              </Text>
            ))}
          </View>
        ))}

        <View style={styles.section}>
          <Text variant="titleMedium" style={styles.sectionTitle}>
            {t("about.contactTitle")}
          </Text>
          <Text variant="bodyMedium" style={styles.paragraph}>
            {t("about.contactBody")}
          </Text>
          {CONTACT_EMAIL ? (
            <Text
              variant="bodyMedium"
              style={styles.link}
              accessibilityRole="link"
              onPress={() => Linking.openURL(`mailto:${CONTACT_EMAIL}`)}
            >
              {CONTACT_EMAIL}
            </Text>
          ) : (
            <Text variant="bodyMedium" style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(ISSUES_URL)}>
              {t("about.reportLink")}
            </Text>
          )}
        </View>

        <View style={styles.section}>
          <Text variant="titleMedium" style={styles.sectionTitle}>
            {t("about.creditsTitle")}
          </Text>
          <Text variant="bodyMedium" style={styles.paragraph}>
            {t("about.creditsBody")}
          </Text>
          {CREDIT_LINKS.map(({ key, url }) => (
            <Text key={key} variant="bodyMedium" style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(url)}>
              {t(key)}
            </Text>
          ))}
          <Text variant="bodyMedium" style={styles.link} accessibilityRole="link" onPress={() => router.push("/privacy")}>
            {t("privacy.title")}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function makeStyles(colors: ColorTokens, writingDirection: "rtl" | "ltr") {
  // Paper's <Text> pins textAlign to 'left' (and writingDirection to 'ltr'
  // on web), so both are stated on every text style. Alignment is always
  // right — the layout doesn't change with the language.
  const text = { textAlign: "right" as const, writingDirection };
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    // The bottom padding clears the floating tab bar on phone-width screens.
    content: { padding: spacing.md },
    pageTitle: { fontFamily: fonts.displayBold, color: colors.textMuted, marginBottom: spacing.xs, ...text },
    contentDesktop: { width: "100%", maxWidth: 800, marginHorizontal: "auto" },
    brand: { fontFamily: fonts.display, fontSize: 30, color: colors.text, ...text },
    slogan: { color: colors.textMuted, marginTop: spacing.xs, ...text },
    section: {
      marginTop: spacing.lg,
      padding: spacing.md,
      gap: spacing.sm,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    sectionTitle: { fontFamily: fonts.displayBold, color: colors.text, ...text },
    paragraph: { color: colors.textMuted, lineHeight: 22, ...text },
    link: { color: colors.primary, fontFamily: fonts.bodyBold, ...text },
  });
}
