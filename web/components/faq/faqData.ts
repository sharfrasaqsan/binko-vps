export type FaqLang = "en" | "ta" | "si";
export type FaqCategoryKey = "plans" | "renewal" | "payment" | "connection";

export interface FaqItem {
  q: string;
  a: string;
}

export interface FaqCategory {
  key: FaqCategoryKey;
  title: string;
  items: FaqItem[];
}

export interface FaqLangContent {
  label: string;
  searchPlaceholder: string;
  emptyText: string;
  categories: FaqCategory[];
}

export const FAQ_CONTENT: Record<FaqLang, FaqLangContent> = {
  en: {
    label: "English",
    searchPlaceholder: "Search FAQ...",
    emptyText: "No matching questions found.",
    categories: [
      {
        key: "plans",
        title: "Plans and data",
        items: [
          {
            q: "How often does my data reset?",
            a: "Your plan's monthly GB allowance resets every 30 days from your period start date. Unlimited plans have no data cap. Your Dashboard shows a 30-day period timeline of used, current, and upcoming resets.",
          },
          {
            q: "Does unused data roll over to the next 30-day period?",
            a: "No. Unused data expires at the end of each 30-day period when your usage resets.",
          },
          {
            q: "Can I choose which server or inbound to use?",
            a: "Yes. When ordering a new connection on Plans, select your preferred server/inbound before choosing a plan. Renewals stay on the same server.",
          },
          {
            q: "Can I change my plan or connection count before my current plan expires?",
            a: "An existing connection can only be renewed with the same plan, server, and connection count until it expires. However, you can order a separate new connection at any time with a different plan, server, or connection count.",
          },
        ],
      },
      {
        key: "renewal",
        title: "Renewal",
        items: [
          {
            q: "What happens if I renew early while I still have data left?",
            a: "Renewing early while data remains adds time to your expiry date and keeps your current period's usage as it is. Your 30-day resets continue on schedule.",
          },
          {
            q: "What happens if I renew after my current data is used up?",
            a: "If your live usage has reached your plan limit, an approved same-plan renewal starts a new 30-day period immediately and resets your usage.",
          },
        ],
      },
      {
        key: "payment",
        title: "Payment",
        items: [
          {
            q: "How do I pay and what happens after I upload my slip?",
            a: "Transfer the exact total to the bank account shown on Plans using the generated payment reference code, then upload your slip (JPG, PNG, or PDF, max 5 MB). In-person cash payments can also be recorded directly by an admin. Orders require manual approval; once approved, provisioning runs automatically.",
          },
          {
            q: "Can I place a second order while I already have an active or pending order?",
            a: "Yes. You can place a separate order for a new connection at any time. Each new connection is provisioned separately and appears as its own connection tab on your Dashboard.",
          },
          {
            q: "What if I have a billing or refund question?",
            a: "All approved orders are non-refundable. For billing questions before or after submitting an order, please open a support ticket or contact us on WhatsApp.",
          },
        ],
      },
      {
        key: "connection",
        title: "Connection",
        items: [
          {
            q: "Where do I find my connection link and QR code?",
            a: "Sign in to your Dashboard, select the connection tab you want, and check the My connection panel to show or copy your link and view your QR code.",
          },
          {
            q: "How many devices can I connect at once?",
            a: "Each connection includes 2 simultaneous connections by default, with options for 1 connection or 3 connections (+1 extra) depending on your order.",
          },
        ],
      },
    ],
  },
  ta: {
    label: "தமிழ்",
    searchPlaceholder: "கேள்விகளைத் தேடுங்கள்...",
    emptyText: "பொருந்தும் கேள்விகள் எதுவும் இல்லை.",
    categories: [
      {
        key: "plans",
        title: "திட்டங்கள் மற்றும் டேட்டா",
        items: [
          {
            q: "எனது டேட்டா எத்தனை நாட்களுக்கு ஒருமுறை மீட்டமைக்கப்படும்?",
            a: "உங்கள் திட்டத்தின் டேட்டா அளவு ஒவ்வொரு 30 நாட்களுக்கும் ஒருமுறை மீட்டமைக்கப்படும். Unlimited திட்டங்களுக்கு டேட்டா வரம்பு இல்லை. Dashboard-இல் 30 நாள் காலவரிசை (timeline) காட்டப்படும்.",
          },
          {
            q: "பயன்படுத்தாத டேட்டா அடுத்த மாதத்திற்குச் செல்லுமா?",
            a: "இல்லை. ஒவ்வொரு 30 நாள் காலத்தின் முடிவிலும் பயன்படுத்தாத டேட்டா காலாவதியாகிவிடும்.",
          },
          {
            q: "சர்வர் (Inbound) தேர்ந்தெடுக்க முடியுமா?",
            a: "ஆம். Plans பக்கத்தில் புதிய இணைப்பை ஆர்டர் செய்யும்போது, திட்டத்தைத் தேர்ந்தெடுப்பதற்கு முன் உங்கள் விருப்பமான சர்வரை (Inbound) தேர்ந்தெடுக்கலாம். புதுப்பித்தல் அதே சர்வரில் தொடரும்.",
          },
          {
            q: "திட்டம் முடிவதற்கு முன் திட்டம் அல்லது இணைப்பு எண்ணிக்கையை மாற்ற முடியுமா?",
            a: "தற்போதைய இணைப்பை அதன் காலாவதி தேதி வரை அதே திட்டம் மற்றும் இணைப்பு எண்ணிக்கையுடன் மட்டுமே புதுப்பிக்க முடியும். ஆனால் எந்த நேரத்திலும் வேறு திட்டம் அல்லது சர்வருடன் தனி புதிய இணைப்பை ஆர்டர் செய்யலாம்.",
          },
        ],
      },
      {
        key: "renewal",
        title: "புதுப்பித்தல் (Renewal)",
        items: [
          {
            q: "டேட்டா மீதமிருக்கும்போது முன்கூட்டியே புதுப்பித்தால் என்ன ஆகும்?",
            a: "டேட்டா மீதமிருக்கும்போது புதுப்பித்தால் காலாவதி தேதி மட்டுமே நீட்டிக்கப்படும்; தற்போதைய பயன்பாடு மாறாது. 30 நாள் மீட்டமைப்புகள் தொடரும்.",
          },
          {
            q: "டேட்டா முழுமையாகத் தீர்ந்த பிறகு புதுப்பித்தால் என்ன ஆகும்?",
            a: "உங்கள் டேட்டா வரம்பு முடிந்திருந்தால், அதே திட்டப் புதுப்பிப்பு ஒப்புதல் பெற்றவுடன் புதிய 30 நாள் காலம் உடனே தொடங்கி பயன்பாடு மீட்டமைக்கப்படும்.",
          },
        ],
      },
      {
        key: "payment",
        title: "கட்டணம்",
          items: [
          {
            q: "கட்டணம் செலுத்திய பிறகு என்ன நடக்கும்?",
            a: "Plans பக்கத்தில் காட்டப்படும் வங்கிக் கணக்கிற்கு குறிப்புக் குறியீட்டுடன் (reference code) பணம் செலுத்தி ரசீதைப் பதிவேற்றவும் (JPG, PNG அல்லது PDF, அதிகபட்சம் 5 MB). நேரடி ரொக்கக் கட்டணங்களையும் (cash) நிர்வாகி பதிவு செய்யலாம். ஒப்புதல் பெற்றதும் தானாகச் செயல்படுத்தப்படும்.",
          },
          {
            q: "ஒரு ஆர்டர் நிலுவையில் அல்லது செயலில் இருக்கும்போது இன்னொரு ஆர்டர் செய்ய முடியுமா?",
            a: "ஆம். புதிய இணைப்புக்காக எந்த நேரத்திலும் தனி ஆர்டர் செய்யலாம். ஒவ்வொரு புதிய இணைப்பும் Dashboard-இல் தனித் தாவலாக (tab) தோன்றும்.",
          },
          {
            q: "கட்டணம் அல்லது பணத்தைத் திரும்பப் பெறுவது தொடர்பான கேள்விகளுக்கு என்ன செய்வது?",
            a: "ஒப்புதல் அளிக்கப்பட்ட ஆர்டர்களுக்கு பணம் திரும்ப வழங்கப்படாது (non-refundable). கட்டணக் கேள்விகளுக்கு Tickets அல்லது WhatsApp மூலம் தொடர்பு கொள்ளவும்.",
          },
        ],
      },
      {
        key: "connection",
        title: "இணைப்பு",
        items: [
          {
            q: "எனது இணைப்பு லிங்க், QR குறியீடு மற்றும் இணைக்கப்பட்ட IP-களை எங்கே பார்ப்பது?",
            a: "Dashboard-இல் உங்கள் இணைப்புத் தாவலைத் தேர்ந்தெடுத்து My connection பகுதியில் லிங்கை நகலெடுக்கலாம், QR குறியீட்டைப் பார்க்கலாம், மேலும் தற்போது இணைக்கப்பட்டுள்ள IP எண்ணிக்கையையும் மீதமுள்ள இடங்களையும் பார்க்கலாம்.",
          },
          {
            q: "ஒரே நேரத்தில் எத்தனை சாதனங்களில் இணைக்கலாம்?",
            a: "ஒவ்வொரு இணைப்பிலும் இயல்பாக 2 சாதனங்கள் வரை ஒரே நேரத்தில் இணைக்கலாம்; உங்கள் ஆர்டரைப் பொறுத்து 1 இணைப்பு அல்லது 3 இணைப்புகள் (+1 கூடுதல்) விருப்பங்களும் உள்ளன.",
          },
        ],
      },
    ],
  },
  si: {
    label: "සිංහල",
    searchPlaceholder: "ප්‍රශ්න සොයන්න...",
    emptyText: "ගැළපෙන ප්‍රශ්න හමු නොවීය.",
    categories: [
      {
        key: "plans",
        title: "සැලසුම් සහ දත්ත",
        items: [
          {
            q: "මගේ දත්ත කොපමණ කාලයකට වරක් reset වේද?",
            a: "ඔබේ සැලසුමේ දත්ත ප්‍රමාණය සෑම දින 30 කට වරක්ම reset වේ. Unlimited සැලසුම් සඳහා දත්ත සීමාවක් නොමැත. Dashboard හි දින 30 කාලසටහන (timeline) පෙන්වයි.",
          },
          {
            q: "භාවිතා නොකළ දත්ත ඊළඟ මාසයට එකතු වේද?",
            a: "නැත. සෑම දින 30 කාලසීමාවක් අවසානයේදීම භාවිතා නොකළ දත්ත කල් ඉකුත් වේ.",
          },
          {
            q: "මට server (Inbound) එක තෝරා ගත හැකිද?",
            a: "ඔව්. Plans පිටුවේ නව සම්බන්ධතාවයක් ඇණවුම් කරන විට සැලසුම තේරීමට පෙර ඔබ කැමති server (Inbound) එක තෝරාගත හැක. අලුත් කිරීම් (Renewals) එම server එකේම පවතී.",
          },
          {
            q: "වත්මන් සැලසුම කල් ඉකුත් වීමට පෙර සැලසුම හෝ සම්බන්ධතා ගණන වෙනස් කළ හැකිද?",
            a: "පවතින සම්බන්ධතාවයක් කල් ඉකුත් වන තුරු එම සැලසුම හා සම්බන්ධතා ගණනම පමණක් අලුත් කළ හැක. නමුත් ඕනෑම වේලාවක වෙනත් සැලසුමක් හෝ server එකක් සමඟ වෙනම නව සම්බන්ධතාවයක් ඇණවුම් කළ හැක.",
          },
        ],
      },
      {
        key: "renewal",
        title: "අලුත් කිරීම (Renewal)",
        items: [
          {
            q: "දත්ත ඉතිරිව තිබියදී කලින් අලුත් කළහොත් කුමක් සිදුවේද?",
            a: "දත්ත ඉතිරිව තිබියදී අලුත් කළහොත් කල් ඉකුත් වන දිනය පමණක් දීර්ඝ වන අතර වත්මන් කාලසීමාවේ භාවිතය එලෙසම පවතී.",
          },
          {
            q: "දත්ත සම්පූර්ණයෙන් අවසන් වූ පසු අලුත් කළහොත් කුමක් සිදුවේද?",
            a: "දත්ත සීමාව අවසන් නම්, අනුමත කළ එම සැලසුම් අලුත් කිරීම මඟින් වහාම නව දින 30 කාලසීමාවක් ආරම්භ කර දත්ත භාවිතය reset කෙරේ.",
          },
        ],
      },
      {
        key: "payment",
        title: "ගෙවීම්",
        items: [
          {
            q: "ගෙවීම සිදු කර රිසිට්පත එවූ පසු කුමක් සිදුවේද?",
            a: "Plans පිටුවේ ඇති බැංකු ගිණුමට ලබා දෙන reference code එක සමඟ මුදල් ගෙවා රිසිට්පත (JPG, PNG, හෝ PDF, උපරිම 5 MB) උඩුගත කරන්න. අතින් සිදු කරන මුදල් ගෙවීම් (cash) පරිපාලක විසින් ඇතුළත් කළ හැක. අනුමත කළ පසු ස්වයංක්‍රීයව සක්‍රීය වේ.",
          },
          {
            q: "ඇණවුමක් විභාග වෙමින් හෝ සක්‍රීයව තිබියදී තවත් ඇණවුමක් දැමිය හැකිද?",
            a: "ඔව්. නව සම්බන්ධතාවයක් සඳහා ඕනෑම වේලාවක වෙනම ඇණවුමක් දැමිය හැක. සෑම නව සම්බන්ධතාවයක්ම Dashboard හි වෙනම tab එකක් ලෙස පෙන්වයි.",
          },
          {
            q: "ගෙවීම් හෝ මුදල් ආපසු ලබා ගැනීම පිළිබඳ ගැටලුවක් ඇත්නම් කුමක් කළ යුතුද?",
            a: "අනුමත කළ ඇණවුම් සඳහා මුදල් ආපසු ගෙවනු නොලැබේ (non-refundable). ගෙවීම් ගැටලු සඳහා support ticket එකක් විවෘත කරන්න හෝ WhatsApp මඟින් සම්බන්ධ වන්න.",
          },
        ],
      },
      {
        key: "connection",
        title: "සම්බන්ධතාවය",
        items: [
          {
            q: "මගේ සම්බන්ධතා සබැඳිය, QR කේතය සහ සම්බන්ධිත IP ගණන සොයා ගන්නේ කොහෙන්ද?",
            a: "Dashboard හි අදාළ සම්බන්ධතා tab එක තෝරා My connection කොටසෙන් සබැඳිය copy කිරීමට, QR කේතය බැලීමට සහ දැනට සම්බන්ධ වී ඇති IP ගණන හා ඉතිරි IP ගණන බලා ගැනීමට හැකිය.",
          },
          {
            q: "එකවර උපාංග කීයක් සම්බන්ධ කළ හැකිද?",
            a: "සෑම සම්බන්ධතාවයකටම සාමාන්‍යයෙන් එකවර සම්බන්ධතා 2 ක් ඇතුළත් වන අතර, ඔබේ ඇණවුම අනුව සම්බන්ධතා 1 ක් හෝ 3 ක් (+1 අමතර) ලබා ගත හැක.",
          },
        ],
      },
    ],
  },
};
