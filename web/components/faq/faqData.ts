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
            a: "Your plan's monthly GB allowance resets every 30 days from your period start date. Unlimited plans have no data cap.",
          },
          {
            q: "Does unused data roll over to the next 30-day period?",
            a: "No. Unused data expires at the end of each 30-day period when your usage resets.",
          },
          {
            q: "Can I change my plan or connection count before my current plan expires?",
            a: "No. While your current plan is active, you can only renew the same plan with the same number of connections. You can choose a different plan or connection count after your current expiry date.",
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
            a: "Transfer the exact total to the bank account shown on Plans using the generated payment reference code, then upload your slip (JPG, PNG, or PDF, max 5 MB). Orders require manual approval; once approved, provisioning runs automatically.",
          },
          {
            q: "Can I place a second order while one is pending?",
            a: "No. Only one open order is allowed at a time until your current order is completed or rejected.",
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
            a: "Sign in to your Dashboard and open the My connection card to copy your link or view your QR code.",
          },
          {
            q: "How many devices can I connect at once?",
            a: "Depending on your order, your plan allows either 1 connection (IP) or 2 simultaneous connections.",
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
            a: "உங்கள் திட்டத்தின் டேட்டா அளவு ஒவ்வொரு 30 நாட்களுக்கும் ஒருமுறை மீட்டமைக்கப்படும். Unlimited திட்டங்களுக்கு டேட்டா வரம்பு இல்லை.",
          },
          {
            q: "பயன்படுத்தாத டேட்டா அடுத்த மாதத்திற்குச் செல்லுமா?",
            a: "இல்லை. ஒவ்வொரு 30 நாள் காலத்தின் முடிவிலும் பயன்படுத்தாத டேட்டா காலாவதியாகிவிடும்.",
          },
          {
            q: "திட்டம் முடிவதற்கு முன் திட்டம் அல்லது இணைப்பு எண்ணிக்கையை மாற்ற முடியுமா?",
            a: "இல்லை. தற்போதைய திட்டம் செயலில் இருக்கும்போது அதே திட்டத்தையும் அதே இணைப்பு எண்ணிக்கையையும் மட்டுமே புதுப்பிக்க முடியும். காலாவதி தேதிக்குப் பிறகு மாற்றலாம்.",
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
            a: "Plans பக்கத்தில் காட்டப்படும் வங்கிக் கணக்கிற்கு குறிப்புக் குறியீட்டுடன் (reference code) பணம் செலுத்தி ரசீதைப் பதிவேற்றவும் (JPG, PNG அல்லது PDF, அதிகபட்சம் 5 MB). ஆர்டர்கள் கைமுறையாக (manual approval) சரிபார்க்கப்பட்டு ஒப்புதல் பெற்றதும் தானாகச் செயல்படுத்தப்படும்.",
          },
          {
            q: "ஒரு ஆர்டர் நிலுவையில் இருக்கும்போது இன்னொரு ஆர்டர் செய்ய முடியுமா?",
            a: "இல்லை. தற்போதைய ஆர்டர் முடியும் வரை அல்லது நிராகரிக்கப்படும் வரை ஒரு நேரத்தில் ஒரு திறந்த ஆர்டர் மட்டுமே அனுமதிக்கப்படும்.",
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
            q: "எனது இணைப்பு லிங்க் மற்றும் QR குறியீடு எங்கே இருக்கும்?",
            a: "Dashboard-இல் உள்ள My connection பகுதியில் உங்கள் லிங்கை நகலெடுக்கலாம் அல்லது QR குறியீட்டைப் பார்க்கலாம்.",
          },
          {
            q: "ஒரே நேரத்தில் எத்தனை சாதனங்களில் இணைக்கலாம்?",
            a: "உங்கள் ஆர்டரைப் பொறுத்து 1 இணைப்பு (IP) அல்லது 2 இணைப்புகள் வரை ஒரே நேரத்தில் பயன்படுத்தலாம்.",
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
            a: "ඔබේ සැලසුමේ දත්ත ප්‍රමාණය සෑම දින 30 කට වරක්ම reset වේ. Unlimited සැලසුම් සඳහා දත්ත සීමාවක් නොමැත.",
          },
          {
            q: "භාවිතා නොකළ දත්ත ඊළඟ මාසයට එකතු වේද?",
            a: "නැත. සෑම දින 30 කාලසීමාවක් අවසානයේදීම භාවිතා නොකළ දත්ත කල් ඉකුත් වේ.",
          },
          {
            q: "වත්මන් සැලසුම කල් ඉකුත් වීමට පෙර සැලසුම හෝ සම්බන්ධතා ගණන වෙනස් කළ හැකිද?",
            a: "නැත. සැලසුම ක්‍රියාත්මකව පවතින තුරු ඔබට අලුත් කළ හැක්කේ එම සැලසුම සහ එම සම්බන්ධතා ගණනම පමණි. කල් ඉකුත් වීමෙන් පසු වෙනස් කළ හැක.",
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
            a: "Plans පිටුවේ ඇති බැංකු ගිණුමට ලබා දෙන reference code එක සමඟ මුදල් ගෙවා රිසිට්පත (JPG, PNG, හෝ PDF, උපරිම 5 MB) උඩුගත කරන්න. ඇණවුම් අතින් (manual approval) පරීක්ෂා කර අනුමත කළ පසු ස්වයංක්‍රීයව සක්‍රීය වේ.",
          },
          {
            q: "ඇණවුමක් විභාග වෙමින් තිබියදී තවත් ඇණවුමක් දැමිය හැකිද?",
            a: "නැත. වත්මන් ඇණවුම අවසන් වන තුරු හෝ ප්‍රතික්ෂේප වන තුරු එක් වරකට එක් විවෘත ඇණවුමක් පමණක් තැබිය හැක.",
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
            q: "මගේ සම්බන්ධතා සබැඳිය සහ QR කේතය සොයා ගන්නේ කොහෙන්ද?",
            a: "Dashboard හි My connection කාඩ්පතෙන් ඔබේ සබැඳිය copy කිරීමට හෝ QR කේතය බැලීමට හැකිය.",
          },
          {
            q: "එකවර උපාංග කීයක් සම්බන්ධ කළ හැකිද?",
            a: "ඔබේ ඇණවුම අනුව එකවර සම්බන්ධතා 1 ක් (IP) හෝ 2 ක් භාවිතා කළ හැක.",
          },
        ],
      },
    ],
  },
};
