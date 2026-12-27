export type GuideLang = "en" | "ta" | "si";
export type GuidePlatform = "android" | "windows";

export interface GuideStep {
  title: string;
  body: string;
  checkLabel?: string;
  link?: { label: string; href: string };
  imageSrc: string;
  imageAlt: string;
}

export interface GuideFaqItem {
  title: string;
  detail: string;
}

export interface GuideLangContent {
  label: string;
  intro: string;
  dashboardLink: string;
  placeholderLabel: string;
  tapToEnlargeLabel: string;
  closeLabel: string;
  checkBadgeLabel: string;
  usingBinkoTitle: string;
  usingBinkoItems: GuideFaqItem[];
  troubleshootingTitle: string;
  troubleshootingItems: GuideFaqItem[];
  platforms: Record<
    GuidePlatform,
    {
      label: string;
      appName: string;
      steps: GuideStep[];
      note: string;
    }
  >;
}

export const GUIDE_CONTENT: Record<GuideLang, GuideLangContent> = {
  en: {
    label: "English",
    intro:
      "Follow these numbered steps to install NetMod and import your Binko connection.",
    dashboardLink: "Open Dashboard for link / QR",
    placeholderLabel: "Screenshot not added yet",
    tapToEnlargeLabel: "Tap to enlarge",
    closeLabel: "Close",
    checkBadgeLabel: "Verify exact button name in NetMod",
    usingBinkoTitle: "Using Binko",
    usingBinkoItems: [
      {
        title: "Usage",
        detail:
          "Your Dashboard shows remaining data, used GB, and plan limit in real time.",
      },
      {
        title: "Data reset date",
        detail:
          "Multi-month plans reset data every 30 days. Check Next data reset on your Dashboard.",
      },
      {
        title: "Renew",
        detail:
          "Tap One-tap renew on your Dashboard or open Plans to submit a renewal slip.",
      },
      {
        title: "Support ticket",
        detail:
          "Open Tickets in the menu to contact support and track replies in one place.",
      },
    ],
    troubleshootingTitle: "Troubleshooting",
    troubleshootingItems: [
      {
        title: "Link won't import",
        detail:
          "Copy the full link again using the Copy button on your Dashboard (avoid extra spaces), or scan the QR code on Android.",
      },
      {
        title: "Connected but no internet",
        detail:
          "Disconnect and reconnect in NetMod, make sure your device time is automatic, and verify your plan has data and days left.",
      },
      {
        title: "Plan expired",
        detail:
          "Renew your plan on the Plans page. Once approved, your connection reactivates automatically.",
      },
      {
        title: "Data used up",
        detail:
          "Wait for your next 30-day reset date, or renew early—if your current data is used up, an approved same-plan renewal resets usage immediately.",
      },
      {
        title: "Connection limit reached",
        detail:
          "Your plan allows 1 or 2 simultaneous connections. Disconnect from another device before connecting a new one.",
      },
    ],
    platforms: {
      android: {
        label: "Android",
        appName: "NetMod VPN Client (Google Play)",
        steps: [
          {
            title: "Install NetMod",
            body: "Download and install the official NetMod app from Google Play.",
            link: {
              label: "Download on Google Play",
              href: "https://play.google.com/store/apps/details?id=com.netmod.syna",
            },
            imageSrc: "/guide/android-1.png",
            imageAlt: "Install NetMod on Android from Google Play",
          },
          {
            title: "Copy your link or open QR in Binko",
            body: "Sign in to your Binko Dashboard, open My connection, and tap Copy (or Show QR).",
            imageSrc: "/guide/android-2.png",
            imageAlt: "Copy link or show QR code in Binko Dashboard",
          },
          {
            title: "Import from clipboard or scan QR",
            body: "Open NetMod, open the add/import menu, and choose clipboard import or QR scan.",
            checkLabel: "Confirm exact '+' / import menu label in your NetMod version.",
            imageSrc: "/guide/android-3.png",
            imageAlt: "Import Binko link or scan QR in NetMod Android",
          },
          {
            title: "Select the imported profile",
            body: "Tap the newly added Binko profile in your NetMod profile list.",
            checkLabel: "Confirm profile selection layout in your NetMod version.",
            imageSrc: "/guide/android-4.png",
            imageAlt: "Select imported Binko profile in NetMod Android",
          },
          {
            title: "Connect",
            body: "Start the connection in NetMod and accept the Android VPN permission prompt if asked.",
            checkLabel: "Confirm Connect / Start toggle label in your NetMod version.",
            imageSrc: "/guide/android-5.png",
            imageAlt: "Connect VPN in NetMod Android",
          },
          {
            title: "Check it works",
            body: "Open a website in your browser to confirm traffic is flowing.",
            imageSrc: "/guide/android-6.png",
            imageAlt: "Verify connection works on Android",
          },
        ],
        note: "Keep your connection link private and stay within your plan's connection limit.",
      },
      windows: {
        label: "Windows",
        appName: "NetMod VPN Client (SourceForge)",
        steps: [
          {
            title: "Install NetMod",
            body: "Download and install the official NetMod Windows client from SourceForge.",
            link: {
              label: "Download on SourceForge",
              href: "https://sourceforge.net/projects/netmodhttp/",
            },
            imageSrc: "/guide/windows-1.png",
            imageAlt: "Download NetMod for Windows from SourceForge",
          },
          {
            title: "Copy your link from Binko",
            body: "Open your Binko Dashboard in your browser, find My connection, and click Copy.",
            imageSrc: "/guide/windows-2.png",
            imageAlt: "Copy connection link from Binko Dashboard on Windows",
          },
          {
            title: "Import from clipboard",
            body: "Open NetMod on Windows, open the add/import menu, and import your link from the clipboard.",
            checkLabel: "Confirm exact Add / Import button label in NetMod Windows.",
            imageSrc: "/guide/windows-3.png",
            imageAlt: "Import link from clipboard in NetMod Windows",
          },
          {
            title: "Select the imported profile",
            body: "Choose the imported Binko profile in NetMod.",
            checkLabel: "Confirm profile list selection in NetMod Windows.",
            imageSrc: "/guide/windows-4.png",
            imageAlt: "Select imported profile in NetMod Windows",
          },
          {
            title: "Connect",
            body: "Start the connection in NetMod and allow Windows Firewall access if prompted.",
            checkLabel: "Confirm Connect / Start button label in NetMod Windows.",
            imageSrc: "/guide/windows-5.png",
            imageAlt: "Connect in NetMod Windows",
          },
          {
            title: "Check it works",
            body: "Open a webpage in your browser to verify the connection is working.",
            imageSrc: "/guide/windows-6.png",
            imageAlt: "Verify connection works on Windows",
          },
        ],
        note: "Keep your connection link private and stay within your plan's connection limit.",
      },
    },
  },
  ta: {
    label: "தமிழ்",
    intro:
      "NetMod செயலியை நிறுவி உங்கள் Binko இணைப்பைச் சேர்க்க கீழே உள்ள படிகளைப் பின்பற்றவும்.",
    dashboardLink: "இணைப்பு / QR பெற Dashboard திறக்கவும்",
    placeholderLabel: "திரைப்படம் (Screenshot) இன்னும் சேர்க்கப்படவில்லை",
    tapToEnlargeLabel: "பெரிதாக்க தட்டவும்",
    closeLabel: "மூடு",
    checkBadgeLabel: "NetMod-இல் பொத்தானின் பெயரைச் சரிபார்க்கவும்",
    usingBinkoTitle: "Binko பயன்பாடு",
    usingBinkoItems: [
      {
        title: "பயன்பாட்டு அளவு (Usage)",
        detail:
          "Dashboard-இல் மீதமுள்ள டேட்டா, பயன்படுத்திய GB மற்றும் திட்ட வரம்பை நேரலையில் பார்க்கலாம்.",
      },
      {
        title: "டேட்டா மீட்டமைப்பு தேதி (Data reset)",
        detail:
          "பல மாதத் திட்டங்களில் ஒவ்வொரு 30 நாட்களுக்கும் டேட்டா மீட்டமைக்கப்படும். Dashboard-இல் Next data reset தேதியைப் பார்க்கவும்.",
      },
      {
        title: "புதுப்பித்தல் (Renew)",
        detail:
          "Dashboard-இல் One-tap renew அழுத்தவும் அல்லது Plans பக்கத்தில் புதிய ரசீதைப் பதிவேற்றவும்.",
      },
      {
        title: "ஆதரவு டிக்கெட் (Support ticket)",
        detail:
          "உதவிக்கு மெனுவில் உள்ள Tickets பக்கத்திற்குச் சென்று புதிய டிக்கெட் திறக்கவும்.",
      },
    ],
    troubleshootingTitle: "சிக்கல் தீர்வு",
    troubleshootingItems: [
      {
        title: "இணைப்பு import ஆகவில்லை",
        detail:
          "Dashboard-இல் Copy பொத்தானை அழுத்தி முழு இணைப்பையும் மீண்டும் நகலெடுக்கவும், அல்லது Android-இல் QR குறியீட்டை ஸ்கேன் செய்யவும்.",
      },
      {
        title: "இணைந்தது, ஆனால் இணையம் இல்லை",
        detail:
          "NetMod-இல் துண்டித்து மீண்டும் இணைக்கவும்; சாதனத்தின் நேரம் தானியங்கி (Automatic) நிலையில் உள்ளதா மற்றும் திட்டத்தில் டேட்டா உள்ளதா எனச் சரிபார்க்கவும்.",
      },
      {
        title: "திட்டம் காலாவதியானது (Plan expired)",
        detail:
          "Plans பக்கத்தில் புதுப்பிக்கவும். ஒப்புதல் கிடைத்ததும் இணைப்பு தானாகச் செயல்படும்.",
      },
      {
        title: "டேட்டா தீர்ந்துவிட்டது (Data used up)",
        detail:
          "அடுத்த 30 நாள் மீட்டமைப்பு தேதி வரை காத்திருக்கவும் அல்லது அதே திட்டத்தைப் புதுப்பிக்கவும் — டேட்டா தீர்ந்திருந்தால் ஒப்புதலுக்குப் பிறகு உடனே மீட்டமைக்கப்படும்.",
      },
      {
        title: "இணைப்பு வரம்பு முடிந்தது (Connection limit)",
        detail:
          "உங்கள் திட்டம் 1 அல்லது 2 இணைப்புகளை மட்டுமே அனுமதிக்கிறது. புதிய சாதனத்தை இணைக்கும் முன் மற்ற சாதனத்தில் துண்டிக்கவும்.",
      },
    ],
    platforms: {
      android: {
        label: "Android",
        appName: "NetMod VPN Client (Google Play)",
        steps: [
          {
            title: "NetMod நிறுவவும்",
            body: "Google Play Store-இல் இருந்து அதிகாரப்பூர்வ NetMod செயலியைப் பதிவிறக்கி நிறுவவும்.",
            link: {
              label: "Google Play-இல் பதிவிறக்கவும்",
              href: "https://play.google.com/store/apps/details?id=com.netmod.syna",
            },
            imageSrc: "/guide/android-1.png",
            imageAlt: "Android-இல் Google Play மூலம் NetMod நிறுவல்",
          },
          {
            title: "Binko இணைப்பை நகலெடுக்கவும்",
            body: "Binko Dashboard-இல் My connection பகுதியில் Copy (அல்லது Show QR) அழுத்தவும்.",
            imageSrc: "/guide/android-2.png",
            imageAlt: "Binko Dashboard-இல் இணைப்பு நகலெடுத்தல்",
          },
          {
            title: "Clipboard அல்லது QR மூலம் import செய்யவும்",
            body: "NetMod திறந்து சேர்க்கும்/import மெனுவில் clipboard அல்லது QR scan-ஐத் தேர்ந்தெடுக்கவும்.",
            checkLabel: "உங்கள் NetMod பதிப்பில் '+' / import பொத்தான் பெயரைச் சரிபார்க்கவும்.",
            imageSrc: "/guide/android-3.png",
            imageAlt: "NetMod Android-இல் import செய்தல்",
          },
          {
            title: "சேர்த்த சுயவிவரத்தைத் தேர்ந்தெடுக்கவும்",
            body: "பட்டியலில் உள்ள புதிய Binko சுயவிவரத்தைத் (profile) தட்டவும்.",
            checkLabel: "NetMod பதிப்பில் சுயவிவரப் பட்டியல் அமைப்பைச் சரிபார்க்கவும்.",
            imageSrc: "/guide/android-4.png",
            imageAlt: "NetMod Android-இல் Binko சுயவிவரத் தேர்வு",
          },
          {
            title: "இணைக்கவும் (Connect)",
            body: "NetMod-இல் இணைப்பைத் தொடங்கி, Android VPN அனுமதி கேட்டால் ஏற்கவும்.",
            checkLabel: "NetMod பதிப்பில் Connect / Start பொத்தான் பெயரைச் சரிபார்க்கவும்.",
            imageSrc: "/guide/android-5.png",
            imageAlt: "NetMod Android-இல் VPN இணைப்பு",
          },
          {
            title: "இணையம் வேலை செய்கிறதா எனச் சரிபார்க்கவும்",
            body: "உலாவியில் (Browser) ஒரு இணையதளத்தைத் திறந்து உறுதிப்படுத்தவும்.",
            imageSrc: "/guide/android-6.png",
            imageAlt: "Android இணைப்பு வேலை செய்வதைச் சரிபார்த்தல்",
          },
        ],
        note: "உங்கள் இணைப்பைப் பாதுகாப்பாக வைத்திருங்கள் மற்றும் அனுமதிக்கப்பட்ட இணைப்பு எண்ணிக்கைக்குள் பயன்படுத்துங்கள்.",
      },
      windows: {
        label: "Windows",
        appName: "NetMod VPN Client (SourceForge)",
        steps: [
          {
            title: "NetMod நிறுவவும்",
            body: "SourceForge-இல் இருந்து அதிகாரப்பூர்வ NetMod Windows செயலியைப் பதிவிறக்கி நிறுவவும்.",
            link: {
              label: "SourceForge-இல் பதிவிறக்கவும்",
              href: "https://sourceforge.net/projects/netmodhttp/",
            },
            imageSrc: "/guide/windows-1.png",
            imageAlt: "SourceForge-இல் NetMod Windows பதிவிறக்கம்",
          },
          {
            title: "Binko இணைப்பை நகலெடுக்கவும்",
            body: "உலாவியில் Binko Dashboard திறந்து My connection-இல் Copy கிளிக் செய்யவும்.",
            imageSrc: "/guide/windows-2.png",
            imageAlt: "Windows-இல் Binko இணைப்பு நகலெடுத்தல்",
          },
          {
            title: "Clipboard-இல் இருந்து import செய்யவும்",
            body: "NetMod Windows-இல் சேர்க்கும்/import மெனுவைத் திறந்து clipboard-இல் இருந்து import செய்யவும்.",
            checkLabel: "NetMod Windows-இல் Add / Import பொத்தான் பெயரைச் சரிபார்க்கவும்.",
            imageSrc: "/guide/windows-3.png",
            imageAlt: "NetMod Windows-இல் clipboard import",
          },
          {
            title: "சுயவிவரத்தைத் தேர்ந்தெடுக்கவும்",
            body: "NetMod-இல் இறக்குமதி செய்யப்பட்ட Binko சுயவிவரத்தைத் தேர்ந்தெடுக்கவும்.",
            checkLabel: "NetMod Windows-இல் சுயவிவரத் தேர்வைச் சரிபார்க்கவும்.",
            imageSrc: "/guide/windows-4.png",
            imageAlt: "NetMod Windows-இல் சுயவிவரத் தேர்வு",
          },
          {
            title: "இணைக்கவும் (Connect)",
            body: "NetMod-இல் இணைப்பைத் தொடங்கி, Windows Firewall அனுமதி கேட்டால் அனுமதிக்கவும்.",
            checkLabel: "NetMod Windows-இல் Connect / Start பொத்தான் பெயரைச் சரிபார்க்கவும்.",
            imageSrc: "/guide/windows-5.png",
            imageAlt: "NetMod Windows-இல் இணைப்பு",
          },
          {
            title: "இணையம் வேலை செய்கிறதா எனச் சரிபார்க்கவும்",
            body: "உலாவியில் ஒரு இணையதளத்தைத் திறந்து இணையம் வேலை செய்வதை உறுதிப்படுத்தவும்.",
            imageSrc: "/guide/windows-6.png",
            imageAlt: "Windows இணைப்பு சரிபார்ப்பு",
          },
        ],
        note: "உங்கள் இணைப்பைப் பாதுகாப்பாக வைத்திருங்கள் மற்றும் அனுமதிக்கப்பட்ட இணைப்பு எண்ணிக்கைக்குள் பயன்படுத்துங்கள்.",
      },
    },
  },
  si: {
    label: "සිංහල",
    intro:
      "NetMod යෙදුම ස්ථාපනය කර ඔබේ Binko සම්බන්ධතාවය එක් කිරීමට පහත පියවර අනුගමනය කරන්න.",
    dashboardLink: "සබැඳිය / QR සඳහා Dashboard විවෘත කරන්න",
    placeholderLabel: "තිර රුව (Screenshot) තවමත් එක් කර නැත",
    tapToEnlargeLabel: "විශාල කිරීමට ඔබන්න",
    closeLabel: "වසන්න",
    checkBadgeLabel: "NetMod හි නිවැරදි බොත්තම පරීක්ෂා කරන්න",
    usingBinkoTitle: "Binko භාවිතය",
    usingBinkoItems: [
      {
        title: "දත්ත භාවිතය (Usage)",
        detail:
          "ඉතිරි දත්ත, භාවිතා කළ GB ප්‍රමාණය සහ සීමාව Dashboard හි සජීවීව පෙන්වයි.",
      },
      {
        title: "දත්ත අලුත් වන දිනය (Data reset)",
        detail:
          "මාස කිහිපයක සැලසුම් සෑම දින 30 කට වරක් අලුත් වේ. Dashboard හි Next data reset දිනය බලන්න.",
      },
      {
        title: "අලුත් කිරීම (Renew)",
        detail:
          "Dashboard හි One-tap renew ඔබන්න හෝ Plans පිටුවට ගොස් ගෙවීම් රිසිට්පතක් එවන්න.",
      },
      {
        title: "සහාය ටිකට් (Support ticket)",
        detail:
          "උදව් සඳහා මෙනුවේ ඇති Tickets පිටුවට ගොස් නව ටිකට් එකක් විවෘත කරන්න.",
      },
    ],
    troubleshootingTitle: "දෝෂ නිරාකරණය",
    troubleshootingItems: [
      {
        title: "සබැඳිය import නොවේ",
        detail:
          "Dashboard හි Copy බොත්තම මඟින් සම්පූර්ණ සබැඳිය නැවත පිටපත් කරන්න, නැතහොත් Android හි QR කේතය scan කරන්න.",
      },
      {
        title: "සම්බන්ධ වුවත් අන්තර්ජාලය නැත",
        detail:
          "NetMod හි විසන්ධි කර නැවත සම්බන්ධ වන්න; උපාංගයේ වේලාව Automatic දැයි සහ සැලසුමේ දත්ත ඉතිරිව ඇත්දැයි පරීක්ෂා කරන්න.",
      },
      {
        title: "සැලසුම කල් ඉකුත් වී ඇත (Plan expired)",
        detail:
          "Plans පිටුවෙන් අලුත් කරන්න. අනුමත වූ පසු සම්බන්ධතාවය ස්වයංක්‍රීයව ක්‍රියාත්මක වේ.",
      },
      {
        title: "දත්ත අවසන් වී ඇත (Data used up)",
        detail:
          "ඊළඟ දින 30 reset දිනය තෙක් රැඳී සිටින්න හෝ එම සැලසුමම අලුත් කරන්න — දත්ත අවසන් නම් අනුමත වූ වහාම usage reset වේ.",
      },
      {
        title: "සම්බන්ධතා සීමාව ඉක්මවා ඇත (Connection limit)",
        detail:
          "ඔබේ සැලසුමට අවසර ඇත්තේ සම්බන්ධතා 1 ක් හෝ 2 ක් පමණි. නව උපාංගයක් සම්බන්ධ කිරීමට පෙර අනෙක් උපාංගය විසන්ධි කරන්න.",
      },
    ],
    platforms: {
      android: {
        label: "Android",
        appName: "NetMod VPN Client (Google Play)",
        steps: [
          {
            title: "NetMod ස්ථාපනය කරන්න",
            body: "Google Play Store වෙතින් නිල NetMod යෙදුම බාගත කර ස්ථාපනය කරන්න.",
            link: {
              label: "Google Play වෙතින් බාගන්න",
              href: "https://play.google.com/store/apps/details?id=com.netmod.syna",
            },
            imageSrc: "/guide/android-1.png",
            imageAlt: "Android හි Google Play මඟින් NetMod ස්ථාපනය",
          },
          {
            title: "Binko සබැඳිය පිටපත් කරන්න",
            body: "Binko Dashboard හි My connection කොටසෙන් Copy (හෝ Show QR) ඔබන්න.",
            imageSrc: "/guide/android-2.png",
            imageAlt: "Binko Dashboard හි සබැඳිය පිටපත් කිරීම",
          },
          {
            title: "Clipboard හෝ QR මඟින් import කරන්න",
            body: "NetMod විවෘත කර add/import මෙනුවෙන් clipboard import හෝ QR scan තෝරන්න.",
            checkLabel: "ඔබේ NetMod අනුවාදයේ '+' / import බොත්තමේ නම පරීක්ෂා කරන්න.",
            imageSrc: "/guide/android-3.png",
            imageAlt: "NetMod Android හි import කිරීම",
          },
          {
            title: "එක් කළ profile එක තෝරන්න",
            body: "NetMod ලැයිස්තුවෙන් අලුතින් එක් කළ Binko profile එක තෝරන්න.",
            checkLabel: "NetMod අනුවාදයේ profile තේරීම පරීක්ෂා කරන්න.",
            imageSrc: "/guide/android-4.png",
            imageAlt: "NetMod Android හි profile තේරීම",
          },
          {
            title: "සම්බන්ධ වන්න (Connect)",
            body: "NetMod හි සම්බන්ධතාවය ආරම්භ කර Android VPN අවසරය ඉල්ලුවහොත් අනුමත කරන්න.",
            checkLabel: "NetMod අනුවාදයේ Connect / Start බොත්තම පරීක්ෂා කරන්න.",
            imageSrc: "/guide/android-5.png",
            imageAlt: "NetMod Android හි VPN සම්බන්ධතාවය",
          },
          {
            title: "අන්තර්ජාලය ක්‍රියා කරන බව තහවුරු කරන්න",
            body: "බ්‍රවුසරයේ වෙබ් අඩවියක් විවෘත කර සම්බන්ධතාවය පරීක්ෂා කරන්න.",
            imageSrc: "/guide/android-6.png",
            imageAlt: "Android සම්බන්ධතාවය පරීක්ෂා කිරීම",
          },
        ],
        note: "ඔබේ සම්බන්ධතා සබැඳිය පුද්ගලිකව තබා ගන්න සහ අවසර ලත් සම්බන්ධතා සීමාව තුළ භාවිතා කරන්න.",
      },
      windows: {
        label: "Windows",
        appName: "NetMod VPN Client (SourceForge)",
        steps: [
          {
            title: "NetMod ස්ථාපනය කරන්න",
            body: "SourceForge වෙතින් නිල NetMod Windows යෙදුම බාගත කර ස්ථාපනය කරන්න.",
            link: {
              label: "SourceForge වෙතින් බාගන්න",
              href: "https://sourceforge.net/projects/netmodhttp/",
            },
            imageSrc: "/guide/windows-1.png",
            imageAlt: "SourceForge වෙතින් NetMod Windows බාගත කිරීම",
          },
          {
            title: "Binko සබැඳිය පිටපත් කරන්න",
            body: "බ්‍රවුසරයෙන් Binko Dashboard විවෘත කර My connection හි Copy ක්ලික් කරන්න.",
            imageSrc: "/guide/windows-2.png",
            imageAlt: "Windows හි Binko සබැඳිය පිටපත් කිරීම",
          },
          {
            title: "Clipboard වෙතින් import කරන්න",
            body: "NetMod Windows විවෘත කර add/import මෙනුවෙන් clipboard වෙතින් සබැඳිය import කරන්න.",
            checkLabel: "NetMod Windows හි Add / Import බොත්තමේ නම පරීක්ෂා කරන්න.",
            imageSrc: "/guide/windows-3.png",
            imageAlt: "NetMod Windows හි clipboard import",
          },
          {
            title: "Profile එක තෝරන්න",
            body: "NetMod හි import කළ Binko profile එක තෝරන්න.",
            checkLabel: "NetMod Windows හි profile තේරීම පරීක්ෂා කරන්න.",
            imageSrc: "/guide/windows-4.png",
            imageAlt: "NetMod Windows හි profile තේරීම",
          },
          {
            title: "සම්බන්ධ වන්න (Connect)",
            body: "NetMod හි සම්බන්ධතාවය ආරම්භ කර Windows Firewall අවසරය ඉල්ලුවහොත් අනුමත කරන්න.",
            checkLabel: "NetMod Windows හි Connect / Start බොත්තම පරීක්ෂා කරන්න.",
            imageSrc: "/guide/windows-5.png",
            imageAlt: "NetMod Windows හි සම්බන්ධතාවය",
          },
          {
            title: "අන්තර්ජාලය ක්‍රියා කරන බව තහවුරු කරන්න",
            body: "බ්‍රවුසරයේ වෙබ් අඩවියක් විවෘත කර සම්බන්ධතාවය ක්‍රියා කරන බව තහවුරු කරන්න.",
            imageSrc: "/guide/windows-6.png",
            imageAlt: "Windows සම්බන්ධතාවය පරීක්ෂා කිරීම",
          },
        ],
        note: "ඔබේ සම්බන්ධතා සබැඳිය පුද්ගලිකව තබා ගන්න සහ අවසර ලත් සම්බන්ධතා සීමාව තුළ භාවිතා කරන්න.",
      },
    },
  },
};
