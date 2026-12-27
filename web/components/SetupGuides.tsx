"use client";

import { useState } from "react";
import Link from "next/link";

type Lang = "en" | "ta" | "si";
type Platform = "android" | "iphone" | "windows";

interface PlatformGuide {
  appName: string;
  steps: string[];
  note: string;
}

interface LangContent {
  label: string;
  intro: string;
  dashboardLink: string;
  platforms: Record<Platform, PlatformGuide>;
}

const GUIDES: Record<Lang, LangContent> = {
  en: {
    label: "English",
    intro:
      "Follow these steps to import your personal Binko connection link or QR code.",
    dashboardLink: "Open Dashboard for link / QR",
    platforms: {
      android: {
        appName: "v2rayNG or Hiddify (Google Play)",
        steps: [
          "Install v2rayNG (or Hiddify) from the Google Play Store.",
          "Open your Binko Dashboard, find the My connection card, and tap Copy (or Show QR).",
          "In v2rayNG, tap the + button at the top right and choose Import config from Clipboard (or Scan QR code).",
          "Select the imported Binko profile and tap the Connect button at the bottom right.",
        ],
        note: "Accept the Android VPN permission prompt the first time you connect.",
      },
      iphone: {
        appName: "Streisand or V2Box (App Store)",
        steps: [
          "Install Streisand (or V2Box) from the Apple App Store.",
          "Open your Binko Dashboard, find the My connection card, and tap Copy (or Show QR).",
          "In Streisand, tap + at the top right and choose Import from Clipboard (or Scan QR).",
          "Tap the imported Binko profile and turn the connection switch On.",
        ],
        note: "Tap Allow when iOS asks to add VPN configurations, then authenticate with Face ID or passcode.",
      },
      windows: {
        appName: "v2rayN or Hiddify (Windows)",
        steps: [
          "Download and open Hiddify or v2rayN on your Windows PC.",
          "Open your Binko Dashboard in your browser, go to My connection, and click Copy.",
          "In Hiddify, click New Profile → Add from Clipboard (in v2rayN, press Ctrl+V).",
          "Select the Binko profile and click Connect (enable System Proxy if using v2rayN).",
        ],
        note: "Keep your connection link private and stay within your plan's allowed connections (1 or 2).",
      },
    },
  },
  ta: {
    label: "தமிழ்",
    intro:
      "உங்கள் Binko இணைப்பு (link) அல்லது QR குறியீட்டைச் சேர்க்க கீழே உள்ள படிகளைப் பின்பற்றவும்.",
    dashboardLink: "இணைப்பு / QR காண டாஷ்போர்டை திறக்கவும்",
    platforms: {
      android: {
        appName: "v2rayNG அல்லது Hiddify (Google Play)",
        steps: [
          "Google Play Store-இல் இருந்து v2rayNG (அல்லது Hiddify) செயலியை நிறுவவும்.",
          "Binko டாஷ்போர்டை திறந்து, My connection பகுதியில் Copy (அல்லது Show QR) பொத்தானை அழுத்தவும்.",
          "v2rayNG செயலியில் மேலே வலதுபுறம் உள்ள + ஐ அழுத்தி Import config from Clipboard (அல்லது Scan QR code) என்பதைத் தேர்ந்தெடுக்கவும்.",
          "சேர்க்கப்பட்ட Binko சுயவிவரத்தைத் தேர்ந்தெடுத்து கீழே உள்ள Connect பொத்தானை அழுத்தவும்.",
        ],
        note: "முதல் முறை இணைக்கும்போது Android கேட்கும் VPN அனுமதியை ஏற்கவும்.",
      },
      iphone: {
        appName: "Streisand அல்லது V2Box (App Store)",
        steps: [
          "Apple App Store-இல் இருந்து Streisand (அல்லது V2Box) செயலியை நிறுவவும்.",
          "Binko டாஷ்போர்டை திறந்து, My connection பகுதியில் Copy (அல்லது Show QR) பொத்தானை அழுத்தவும்.",
          "Streisand செயலியில் மேலே வலதுபுறம் உள்ள + ஐ அழுத்தி Import from Clipboard (அல்லது Scan QR) என்பதைத் தேர்ந்தெடுக்கவும்.",
          "சேர்க்கப்பட்ட Binko இணைப்பைத் தேர்ந்தெடுத்து On செய்யவும்.",
        ],
        note: "iOS கேட்கும் VPN அனுமதிக்கு Allow அழுத்தி Face ID அல்லது கடவுச்சொல் மூலம் உறுதிப்படுத்தவும்.",
      },
      windows: {
        appName: "v2rayN அல்லது Hiddify (Windows)",
        steps: [
          "உங்கள் Windows கணினியில் Hiddify அல்லது v2rayN மென்பொருளை பதிவிறக்கி திறக்கவும்.",
          "உலாவியில் Binko டாஷ்போர்டை திறந்து My connection பகுதியில் Copy என்பதைக் கிளிக் செய்யவும்.",
          "Hiddify-இல் New Profile → Add from Clipboard என்பதைக் கிளிக் செய்யவும் (v2rayN-இல் Ctrl+V அழுத்தவும்).",
          "Binko சுயவிவரத்தைத் தேர்ந்தெடுத்து Connect என்பதைக் கிளிக் செய்யவும் (v2rayN என்றால் System Proxy-ஐ இயக்கவும்).",
        ],
        note: "உங்கள் இணைப்பை மற்றவர்களுடன் பகிர வேண்டாம்; உங்கள் திட்டத்தில் அனுமதிக்கப்பட்ட இணைப்பு எண்ணிக்கையை (1 அல்லது 2) பின்பற்றவும்.",
      },
    },
  },
  si: {
    label: "සිංහල",
    intro:
      "ඔබේ පුද්ගලික Binko සම්බන්ධතා සබැඳිය හෝ QR කේතය එක් කිරීමට පහත පියවර අනුගමනය කරන්න.",
    dashboardLink: "සබැඳිය / QR සඳහා Dashboard විවෘත කරන්න",
    platforms: {
      android: {
        appName: "v2rayNG හෝ Hiddify (Google Play)",
        steps: [
          "Google Play Store වෙතින් v2rayNG (හෝ Hiddify) යෙදුම ස්ථාපනය කරන්න.",
          "Binko Dashboard විවෘත කර, My connection කොටසේ Copy (හෝ Show QR) බොත්තම ඔබන්න.",
          "v2rayNG හි ඉහළ දකුණු කෙළවරේ + ඔබා Import config from Clipboard (හෝ Scan QR code) තෝරන්න.",
          "එක් කළ Binko පැතිකඩ තෝරා පහළ ඇති Connect බොත්තම ඔබන්න.",
        ],
        note: "පළමු වරට සම්බන්ධ වන විට Android මඟින් ඉල්ලන VPN අවසරය අනුමත කරන්න.",
      },
      iphone: {
        appName: "Streisand හෝ V2Box (App Store)",
        steps: [
          "Apple App Store වෙතින් Streisand (හෝ V2Box) යෙදුම ස්ථාපනය කරන්න.",
          "Binko Dashboard විවෘත කර, My connection කොටසේ Copy (හෝ Show QR) බොත්තම ඔබන්න.",
          "Streisand හි ඉහළ දකුණේ + ඔබා Import from Clipboard (හෝ Scan QR) තෝරන්න.",
          "එක් කළ Binko පැතිකඩ තෝරා සම්බන්ධතාවය On කරන්න.",
        ],
        note: "iOS මඟින් VPN සැකසුම් එක් කිරීමට ඉල්ලන විට Allow ඔබා Face ID හෝ passcode මඟින් තහවුරු කරන්න.",
      },
      windows: {
        appName: "v2rayN හෝ Hiddify (Windows)",
        steps: [
          "ඔබේ Windows පරිගණකයේ Hiddify හෝ v2rayN මෘදුකාංගය බාගත කර විවෘත කරන්න.",
          "බ්‍රවුසරයේ Binko Dashboard විවෘත කර My connection කොටසේ Copy ක්ලික් කරන්න.",
          "Hiddify හි New Profile → Add from Clipboard ක්ලික් කරන්න (v2rayN හි Ctrl+V ඔබන්න).",
          "Binko පැතිකඩ තෝරා Connect ක්ලික් කරන්න (v2rayN නම් System Proxy සක්‍රීය කරන්න).",
        ],
        note: "ඔබේ සම්බන්ධතා සබැඳිය පුද්ගලිකව තබාගන්න සහ ඔබේ සැලැස්මේ අවසර ලත් සම්බන්ධතා ගණන (1 හෝ 2) තුළ රැඳී සිටින්න.",
      },
    },
  },
};

const PLATFORM_LABELS: { id: Platform; label: string }[] = [
  { id: "android", label: "Android" },
  { id: "iphone", label: "iPhone" },
  { id: "windows", label: "Windows" },
];

export function SetupGuides() {
  const [lang, setLang] = useState<Lang>("en");
  const [platform, setPlatform] = useState<Platform>("android");

  const content = GUIDES[lang];
  const guide = content.platforms[platform];

  return (
    <div lang={lang} className="space-y-4">
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-muted">Language</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(["en", "ta", "si"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`rounded-xl border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    lang === code
                      ? "border-brand bg-brand text-white"
                      : "border-border bg-surface-subtle text-foreground hover:bg-surface"
                  }`}
                >
                  {GUIDES[code].label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-muted">Device</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PLATFORM_LABELS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPlatform(item.id)}
                  className={`rounded-xl border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    platform === item.id
                      ? "border-brand bg-brand text-white"
                      : "border-border bg-surface-subtle text-foreground hover:bg-surface"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-muted">
          {content.intro}
        </p>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">
            {PLATFORM_LABELS.find((p) => p.id === platform)?.label} —{" "}
            {guide.appName}
          </h2>
          <Link
            href="/"
            className="text-xs font-medium text-brand-text hover:underline"
          >
            {content.dashboardLink}
          </Link>
        </div>

        <ol className="mt-4 space-y-3">
          {guide.steps.map((step, index) => (
            <li key={index} className="flex items-start gap-3 text-sm leading-relaxed">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-text">
                {index + 1}
              </span>
              <span className="text-foreground">{step}</span>
            </li>
          ))}
        </ol>

        <div className="mt-5 rounded-xl bg-surface-subtle px-4 py-3 text-xs leading-relaxed text-muted">
          {guide.note}
        </div>
      </section>
    </div>
  );
}
