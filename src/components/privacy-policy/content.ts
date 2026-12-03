// GENERATED from the approved "TheCashton Privacy Policy – Version 2.3 – Final Review Draft"
// (policy text only; the Internal Review Notes are not part of the published policy).
// Do not edit the wording by hand: regenerate from the approved document instead.

/** A run of inline text: plain, bold, or a link (website URL or mailto: email). */
export type PolicyRun =
  | { t: "text"; v: string }
  | { t: "bold"; v: string }
  | { t: "link"; v: string; href: string };

export type PolicyBlock =
  | { type: "p"; runs: readonly PolicyRun[] }
  | { type: "h3"; text: string }
  | { type: "ul"; items: readonly (readonly PolicyRun[])[] }
  | { type: "ol"; items: readonly (readonly PolicyRun[])[]; start?: number }
  | { type: "table"; header: readonly string[]; rows: readonly (readonly (readonly PolicyRun[])[])[] };

export interface PolicySection {
  /** Section number as shown in the policy (1–16). */
  number: number;
  title: string;
  blocks: readonly PolicyBlock[];
}

export const POLICY_VERSION = "2.3";

/** Policy heading, exactly as in the approved document. */
export const POLICY_TITLE = "Privacy Policy – TheCashton";

export const POLICY_EFFECTIVE_DATE = { label: "1 December 2026", iso: "2026-12-01" } as const;

/** Lines under the heading (Effective Date, Platform, Operated by), exactly as in the approved document. */
export const POLICY_META: readonly (readonly PolicyRun[])[] = [
  [
    {
      "t": "bold",
      "v": "Effective Date:"
    },
    {
      "t": "text",
      "v": " 1 December 2026"
    }
  ],
  [
    {
      "t": "bold",
      "v": "Platform:"
    },
    {
      "t": "text",
      "v": " TheCashton ("
    },
    {
      "t": "link",
      "v": "https://thecashton.com",
      "href": "https://thecashton.com"
    },
    {
      "t": "text",
      "v": ")"
    }
  ],
  [
    {
      "t": "bold",
      "v": "Operated by:"
    },
    {
      "t": "text",
      "v": " Aston Media"
    }
  ]
];

export const POLICY_SECTIONS: readonly PolicySection[] = [
  {
    "number": 1,
    "title": "Introduction",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "1.1 Welcome to TheCashton. TheCashton is a coupons, deals and cashback platform available at "
          },
          {
            "t": "link",
            "v": "https://thecashton.com",
            "href": "https://thecashton.com"
          },
          {
            "t": "text",
            "v": " (the “Platform”). It is operated by Aston Media, a digital marketing and technology business based in Gurugram, Haryana, India."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "1.2 Through the Platform, users can discover coupons, deals and offers from participating third-party retailers, visit those retailers through links on the Platform, and earn cashback on eligible purchases."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "1.3 We respect your privacy and are committed to protecting your Personal Information. This Privacy Policy sets out how we collect, use, share, protect and retain Personal Information when you access or use the Platform and the Services. It also explains the choices and rights available to you, and how you can contact us."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "1.4 Contact details of the operator:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "bold",
              "v": "Platform:"
            },
            {
              "t": "text",
              "v": " TheCashton"
            }
          ],
          [
            {
              "t": "bold",
              "v": "Website:"
            },
            {
              "t": "text",
              "v": " "
            },
            {
              "t": "link",
              "v": "https://thecashton.com",
              "href": "https://thecashton.com"
            }
          ],
          [
            {
              "t": "bold",
              "v": "Operated by:"
            },
            {
              "t": "text",
              "v": " Aston Media"
            }
          ],
          [
            {
              "t": "bold",
              "v": "Company website:"
            },
            {
              "t": "text",
              "v": " "
            },
            {
              "t": "link",
              "v": "https://astonmediaww.com",
              "href": "https://astonmediaww.com"
            }
          ],
          [
            {
              "t": "bold",
              "v": "Office address:"
            },
            {
              "t": "text",
              "v": " Emaar Digital Greens, Tower B, Sector 61, Golf Course Extension Road, Gurugram, Haryana – 122011, India"
            }
          ],
          [
            {
              "t": "bold",
              "v": "Contact email:"
            },
            {
              "t": "text",
              "v": " "
            },
            {
              "t": "link",
              "v": "contact@astonmediaww.com",
              "href": "mailto:contact@astonmediaww.com"
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "1.5 By accessing or using the Platform, you acknowledge that you have read and understood this Privacy Policy."
          }
        ]
      }
    ]
  },
  {
    "number": 2,
    "title": "Definitions",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "2.1 In this Privacy Policy, unless the context requires otherwise, the following words and expressions have the meanings given below. Words in the singular include the plural, and vice versa."
          }
        ]
      },
      {
        "type": "ol",
        "items": [
          [
            {
              "t": "bold",
              "v": "“TheCashton”"
            },
            {
              "t": "text",
              "v": " means the Platform and the brand under which the Services are offered. “We”, “us” and “our” refer to Aston Media in its capacity as the operator of TheCashton."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Platform”"
            },
            {
              "t": "text",
              "v": " means the website at "
            },
            {
              "t": "link",
              "v": "https://thecashton.com",
              "href": "https://thecashton.com"
            },
            {
              "t": "text",
              "v": ", its sub-pages, and any related features that we operate."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Services”"
            },
            {
              "t": "text",
              "v": " means the services offered through the Platform. These include coupon and deal discovery, redirection to Participating Retailers, cashback tracking, the Wallet, and cashback withdrawals, as and when each is available."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“User”, “you” and “your”"
            },
            {
              "t": "text",
              "v": " refer to any individual who accesses or uses the Platform, whether as a visitor or as an Account holder."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Account”"
            },
            {
              "t": "text",
              "v": " means a registered user account on the Platform."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Personal Information”"
            },
            {
              "t": "text",
              "v": " or "
            },
            {
              "t": "bold",
              "v": "“Personal Data”"
            },
            {
              "t": "text",
              "v": " means any data about an individual who is identifiable by or in relation to that data."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Financial Information”"
            },
            {
              "t": "text",
              "v": " means bank account details, PAN details and other payment-related information provided for verification and cashback withdrawals."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Processing”"
            },
            {
              "t": "text",
              "v": " means any operation performed on Personal Information, wholly or partly by automated means. This includes collection, recording, organisation, storage, use, sharing, disclosure, correction and erasure."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Participating Retailer”"
            },
            {
              "t": "text",
              "v": " means a third-party online retailer, merchant or brand whose offers, coupons or links are listed on the Platform."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Affiliate Network”"
            },
            {
              "t": "text",
              "v": " means a third-party affiliate marketing network or programme that tracks purchases made through referral links and reports eligible transactions to us."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Tracking Link”"
            },
            {
              "t": "text",
              "v": " means a link on the Platform that redirects you to a Participating Retailer and carries information identifying the visit as having come from TheCashton."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Cashback”"
            },
            {
              "t": "text",
              "v": " means an amount that may become payable to you for an eligible purchase tracked through the Platform, as reported by a Participating Retailer or Affiliate Network."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Wallet”"
            },
            {
              "t": "text",
              "v": " means the part of your Account that shows your cashback earnings, their statuses, your available balance and your payment history."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Cookies”"
            },
            {
              "t": "text",
              "v": " means small data files placed on your device by your browser. "
            },
            {
              "t": "bold",
              "v": "“Similar Technologies”"
            },
            {
              "t": "text",
              "v": " include Tracking Links, referral identifiers, click identifiers and session information."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Third Party”"
            },
            {
              "t": "text",
              "v": " means any person or organisation other than you and TheCashton, including Participating Retailers, Affiliate Networks and service providers."
            }
          ],
          [
            {
              "t": "bold",
              "v": "“Applicable Law”"
            },
            {
              "t": "text",
              "v": " means the laws of India that apply to the Processing of Personal Information, as in force from time to time (see Section 3)."
            }
          ]
        ]
      }
    ]
  },
  {
    "number": 3,
    "title": "Why This Privacy Policy?",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "3.1 This Privacy Policy is published to inform you, clearly and in one place, how TheCashton handles Personal Information. It describes:"
          }
        ]
      },
      {
        "type": "ol",
        "items": [
          [
            {
              "t": "text",
              "v": "the types of Personal Information we collect, including Financial Information;"
            }
          ],
          [
            {
              "t": "text",
              "v": "the purposes for which we collect and process it;"
            }
          ],
          [
            {
              "t": "text",
              "v": "the categories of Third Parties with whom it may be shared, and why;"
            }
          ],
          [
            {
              "t": "text",
              "v": "the reasonable security practices we follow to protect it;"
            }
          ],
          [
            {
              "t": "text",
              "v": "how long we retain it; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "the rights available to you and how to contact us with questions, requests or grievances."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "3.2 "
          },
          {
            "t": "bold",
            "v": "Current legal framework."
          },
          {
            "t": "text",
            "v": " The Information Technology Act, 2000 is in force. Section 43A of that Act concerns a body corporate that possesses, deals with or handles sensitive personal data or information in a computer resource, and provides for compensation where negligence in implementing and maintaining reasonable security practices and procedures causes wrongful loss or wrongful gain. The Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011 (the “SPDI Rules”) define sensitive personal data or information to include, among other categories, passwords and financial information such as bank account, credit card, debit card or other payment instrument details."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "The SPDI Rules also contain requirements on publishing a privacy policy, the review and correction of information, the option not to provide information and to withdraw consent, disclosure, and grievance redressal. Some of these requirements are expressed to cover personal information generally, and others apply specifically to sensitive personal data or information. We apply them to the extent they are applicable to the operator of TheCashton, and we handle all Personal Information in accordance with this Privacy Policy."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "3.3 "
          },
          {
            "t": "bold",
            "v": "Digital Personal Data Protection Act, 2023 – phased commencement."
          },
          {
            "t": "text",
            "v": " The Digital Personal Data Protection Act, 2023 (the “DPDP Act”) and the Digital Personal Data Protection Rules, 2025 (the “DPDP Rules”) are being brought into force in three phases:"
          }
        ]
      },
      {
        "type": "ol",
        "items": [
          [
            {
              "t": "bold",
              "v": "In force from 13 November 2025:"
            },
            {
              "t": "text",
              "v": " the definitions, the provisions establishing and governing the Data Protection Board of India, and certain other specified provisions of the DPDP Act, together with Rules 1, 2 and 17 to 21 of the DPDP Rules."
            }
          ],
          [
            {
              "t": "bold",
              "v": "In force from 13 November 2026:"
            },
            {
              "t": "text",
              "v": " the provisions on the registration of Consent Managers and related powers of the Data Protection Board (Section 6(9) and Section 27(1)(d) of the DPDP Act, and Rule 4 of the DPDP Rules)."
            }
          ],
          [
            {
              "t": "bold",
              "v": "Scheduled to come into force on 13 May 2027:"
            },
            {
              "t": "text",
              "v": " the principal obligations of Data Fiduciaries and the rights and duties of individuals. These include notice, consent, legitimate uses, security safeguards, personal data breach intimation, retention and erasure, children’s personal data, the right to access, correction, erasure, grievance redressal and nomination, and the remaining powers and penalty provisions. Rules 3, 5 to 16, 22 and 23 of the DPDP Rules also commence then, and Section 43A of the Information Technology Act, 2000 is omitted from that date."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "3.4 "
          },
          {
            "t": "bold",
            "v": "Effect of the phased commencement."
          },
          {
            "t": "text",
            "v": " Until 13 May 2027, the principal obligations and rights under the DPDP Act described in Section 3.3(3) are not yet in force. References in this Privacy Policy to rights or obligations under the DPDP Act apply only from the date on which the relevant provision comes into force."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "3.5 We will apply this Privacy Policy in accordance with Applicable Law as it stands from time to time, and will update it as further provisions of the DPDP Act and the DPDP Rules come into force."
          }
        ]
      }
    ]
  },
  {
    "number": 4,
    "title": "General",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "4.1 "
          },
          {
            "t": "bold",
            "v": "Scope."
          },
          {
            "t": "text",
            "v": " This Privacy Policy applies to Personal Information collected and processed through the Platform and in connection with the Services, whether you browse the Platform as a visitor or use it with an Account."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "4.2 "
          },
          {
            "t": "bold",
            "v": "Third-party services excluded."
          },
          {
            "t": "text",
            "v": " This Privacy Policy does not apply to websites, applications or services operated by Participating Retailers, Affiliate Networks or other Third Parties, even where you reach them through a link on the Platform. Their own privacy policies and terms govern how they handle your information (see Section 9.6)."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "4.3 "
          },
          {
            "t": "bold",
            "v": "How TheCashton works."
          },
          {
            "t": "text",
            "v": " In summary:"
          }
        ]
      },
      {
        "type": "ol",
        "items": [
          [
            {
              "t": "text",
              "v": "you discover coupons, deals and offers on the Platform;"
            }
          ],
          [
            {
              "t": "text",
              "v": "you click a Participating Retailer’s link through TheCashton;"
            }
          ],
          [
            {
              "t": "text",
              "v": "Tracking Links, Cookies, referral identifiers and click identifiers may be used to attribute your purchase to TheCashton;"
            }
          ],
          [
            {
              "t": "text",
              "v": "Participating Retailers and Affiliate Networks may provide transaction information to verify the purchase;"
            }
          ],
          [
            {
              "t": "text",
              "v": "cashback may appear in your Wallet under Pending, Approved, Paid or other applicable statuses; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "eligible cashback may be withdrawn to your bank account after bank account and PAN verification."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Section 14 explains cookies, affiliate tracking and cashback attribution in detail."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "4.4 "
          },
          {
            "t": "bold",
            "v": "Current and planned features."
          },
          {
            "t": "text",
            "v": " TheCashton is introducing its Services in phases."
          }
        ]
      },
      {
        "type": "ol",
        "items": [
          [
            {
              "t": "bold",
              "v": "When you visit the Platform today,"
            },
            {
              "t": "text",
              "v": " certain visitor-level information may be collected, such as the technical and device information described in Section 5.5 and information from Cookies and Similar Technologies, to the extent those technologies are in use on the Platform. Information you choose to send us, for example by email, is also processed as described in Section 5.6."
            }
          ],
          [
            {
              "t": "bold",
              "v": "Feature-specific information"
            },
            {
              "t": "text",
              "v": " will be collected only once the relevant feature is introduced. This includes Account and contact information, bank account and PAN details, and Wallet and cashback transaction information. At the effective date of this Privacy Policy, some of these features, such as Account registration and login, the Wallet, bank account and PAN verification, and cashback withdrawals, may not yet be available."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "4.5 "
          },
          {
            "t": "bold",
            "v": "Withdrawal methods."
          },
          {
            "t": "text",
            "v": " Cashback withdrawals are intended to be made by bank transfer through NEFT, IMPS or RTGS, as applicable, subject to actual implementation and eligibility."
          }
        ]
      }
    ]
  },
  {
    "number": 5,
    "title": "Collection and Handling of Personal Information",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "To provide the Services, maintain Accounts, track eligible purchases and process cashback payments, we may collect the categories of information described in this Section. We collect information in three ways: directly from you, automatically when you use the Platform, and from Participating Retailers and Affiliate Networks."
          }
        ]
      },
      {
        "type": "h3",
        "text": "5.1 Personal and account information"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "When you register for an Account or use the Platform, we may collect:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "full name;"
            }
          ],
          [
            {
              "t": "text",
              "v": "username and login credentials;"
            }
          ],
          [
            {
              "t": "text",
              "v": "account-related information, such as your account settings and preferences; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "records of verification steps, such as confirmation that your email address or mobile number has been verified."
            }
          ]
        ]
      },
      {
        "type": "h3",
        "text": "5.2 Contact information"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We may collect your email address and mobile number. We may use them to create and secure your Account, to send one-time passwords (OTPs) for verification where OTP verification is provided, to send service notifications, and to respond to your queries. Where OTP verification is provided, a change of email address or mobile number may be confirmed by an OTP."
          }
        ]
      },
      {
        "type": "h3",
        "text": "5.3 Shopping and transaction information"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "When you access a Participating Retailer’s offer through the Platform, we may collect or receive:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "the retailer or merchant name;"
            }
          ],
          [
            {
              "t": "text",
              "v": "click and referral information, such as the date and time of your visit and the Tracking Link used;"
            }
          ],
          [
            {
              "t": "text",
              "v": "shopping transaction details;"
            }
          ],
          [
            {
              "t": "text",
              "v": "order IDs and transaction references;"
            }
          ],
          [
            {
              "t": "text",
              "v": "purchase date and order value;"
            }
          ],
          [
            {
              "t": "text",
              "v": "cashback amounts;"
            }
          ],
          [
            {
              "t": "text",
              "v": "cashback tracking and verification status; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "order cancellation, return or refund information, where provided by the Participating Retailer or Affiliate Network."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "This information helps us identify and verify eligible purchases and calculate applicable cashback. Payments for purchases are made directly to the Participating Retailer on its own website."
          }
        ]
      },
      {
        "type": "h3",
        "text": "5.4 Bank and payment information"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "To verify your identity and process eligible cashback withdrawals, we may collect:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "the account holder’s full name;"
            }
          ],
          [
            {
              "t": "text",
              "v": "bank account number;"
            }
          ],
          [
            {
              "t": "text",
              "v": "IFSC code;"
            }
          ],
          [
            {
              "t": "text",
              "v": "bank name and branch details, where required;"
            }
          ],
          [
            {
              "t": "text",
              "v": "PAN details; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "other information reasonably required for payment verification and compliance."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We use this information for verification, fraud prevention and processing eligible cashback payments through bank transfers, including NEFT, IMPS or RTGS, as applicable. We do not request your bank information for ordinary browsing or coupon discovery. We do not ask for internet banking passwords, ATM PINs or OTPs for cashback withdrawals."
          }
        ]
      },
      {
        "type": "h3",
        "text": "5.5 Technical and device information"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "When you visit the Platform, certain technical information may be collected automatically, depending on the technologies in use on the Platform. This may include:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "IP address;"
            }
          ],
          [
            {
              "t": "text",
              "v": "browser type and version;"
            }
          ],
          [
            {
              "t": "text",
              "v": "device information;"
            }
          ],
          [
            {
              "t": "text",
              "v": "operating system;"
            }
          ],
          [
            {
              "t": "text",
              "v": "website access timestamps;"
            }
          ],
          [
            {
              "t": "text",
              "v": "pages visited;"
            }
          ],
          [
            {
              "t": "text",
              "v": "referral URLs;"
            }
          ],
          [
            {
              "t": "text",
              "v": "Cookies and similar tracking information; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "website usage and interaction data."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "This information helps us maintain website functionality, improve performance, understand user behaviour and protect the Platform."
          }
        ]
      },
      {
        "type": "h3",
        "text": "5.6 Information voluntarily provided by users"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "You may choose to give us other information, for example when you contact us, report a missing cashback, share feedback or make a privacy request. We process such information only to deal with the matter you raised and for the purposes described in this Privacy Policy. Please do not share more Personal Information than the matter requires."
          }
        ]
      }
    ]
  },
  {
    "number": 6,
    "title": "Privacy Statements",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "By using the Platform, you acknowledge and understand the following statements."
          }
        ]
      },
      {
        "type": "h3",
        "text": "6.1 Automatically collected information"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "When you use the Platform, certain information may be collected automatically through your browser, Cookies and Similar Technologies, to the extent those technologies are in use, as described in Section 5.5. Such information is used to operate, secure and improve the Platform."
          }
        ]
      },
      {
        "type": "h3",
        "text": "6.2 IP address and device tracking"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We may record your IP address, browser and device information to help diagnose technical problems, maintain the Platform, understand general usage, and detect and prevent fraudulent activity, including fraudulent cashback claims. IP address and device information may also form part of the information used to attribute purchases (see Section 14)."
          }
        ]
      },
      {
        "type": "h3",
        "text": "6.3 User communications"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "If you write to us, we may retain your message, your contact details and our reply. We use these records to resolve your query, maintain an accurate history of your Account and improve our support."
          }
        ]
      },
      {
        "type": "h3",
        "text": "6.4 Service notifications"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We may send you service-related communications, including:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "Account registration and verification messages;"
            }
          ],
          [
            {
              "t": "text",
              "v": "cashback tracking updates;"
            }
          ],
          [
            {
              "t": "text",
              "v": "order and transaction notifications;"
            }
          ],
          [
            {
              "t": "text",
              "v": "cashback status updates;"
            }
          ],
          [
            {
              "t": "text",
              "v": "payment processing confirmations; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "important Account and policy updates."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Service notifications are part of the Services and may continue even if you opt out of marketing messages."
          }
        ]
      },
      {
        "type": "h3",
        "text": "6.5 Marketing communications and opt-out"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Where you have provided the necessary consent, or another lawful basis applies, we may send promotional communications about coupons, deals, offers and shopping opportunities. You may opt out of promotional communications at any time through the unsubscribe option provided in the communication, where available, or by writing to "
          },
          {
            "t": "link",
            "v": "contact@astonmediaww.com",
            "href": "mailto:contact@astonmediaww.com"
          },
          {
            "t": "text",
            "v": "."
          }
        ]
      },
      {
        "type": "h3",
        "text": "6.6 Customer support and feedback"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "When you contact us for support or share feedback about the Platform, we use the information you provide to respond to you, to investigate the matter raised (for example, a missing cashback), and to improve the Services."
          }
        ]
      },
      {
        "type": "h3",
        "text": "6.7 Accuracy and correction of information"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "You are responsible for ensuring that the information you provide is accurate, complete and up to date. This is especially important for bank account and PAN details, because incorrect details may delay or prevent cashback payments. Where available, you may update your details in your Account settings, or ask us to correct them by writing to "
          },
          {
            "t": "link",
            "v": "contact@astonmediaww.com",
            "href": "mailto:contact@astonmediaww.com"
          },
          {
            "t": "text",
            "v": ". Updated bank details may need to be verified again before payments are made to them."
          }
        ]
      },
      {
        "type": "h3",
        "text": "6.8 Account deletion and withdrawal of consent"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "You may request deletion of your Account, or withdraw consent you have given, by writing to "
          },
          {
            "t": "link",
            "v": "contact@astonmediaww.com",
            "href": "mailto:contact@astonmediaww.com"
          },
          {
            "t": "text",
            "v": " or through the options available in your Account, where provided. Please note that:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "withdrawal of consent does not affect Processing carried out before the withdrawal;"
            }
          ],
          [
            {
              "t": "text",
              "v": "we may be unable to provide some or all of the Services afterwards, for example cashback withdrawals cannot be processed without verified bank details; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "certain records may need to be retained after deletion, as described in Section 10."
            }
          ]
        ]
      }
    ]
  },
  {
    "number": 7,
    "title": "Our Use of Your Information",
    "blocks": [
      {
        "type": "h3",
        "text": "7.1 Purposes of Processing"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We may use the information we collect for the following purposes:"
          }
        ]
      },
      {
        "type": "ol",
        "items": [
          [
            {
              "t": "text",
              "v": "to create and manage your TheCashton Account;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to provide coupons, deals and promotional offers;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to redirect you to Participating Retailer websites;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to track eligible shopping transactions through Affiliate Networks;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to calculate, verify and update cashback earnings;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to maintain Wallet balances and cashback transaction histories;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to verify bank details and PAN information before processing eligible payments;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to process cashback withdrawals through bank transfers;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to communicate Account updates and transaction notifications;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to respond to customer queries and provide support;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to detect suspicious activities, prevent fraud and protect user Accounts;"
            }
          ],
          [
            {
              "t": "text",
              "v": "to improve the Platform, the Services and the user experience; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "to comply with applicable legal, regulatory and tax requirements."
            }
          ]
        ]
      },
      {
        "type": "h3",
        "text": "7.2 Bank details and payment verification"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Before processing a cashback payment, we may require you to submit your bank account information and PAN details for verification. This information may be used to:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "verify the account holder’s identity;"
            }
          ],
          [
            {
              "t": "text",
              "v": "confirm bank account details;"
            }
          ],
          [
            {
              "t": "text",
              "v": "validate PAN information where required;"
            }
          ],
          [
            {
              "t": "text",
              "v": "prevent fraudulent or unauthorised payment requests;"
            }
          ],
          [
            {
              "t": "text",
              "v": "maintain payment and financial records;"
            }
          ],
          [
            {
              "t": "text",
              "v": "process eligible cashback withdrawals; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "meet applicable legal and regulatory requirements."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Cashback payments will be processed only after the applicable verification and eligibility requirements have been satisfied."
          }
        ]
      },
      {
        "type": "h3",
        "text": "7.3 Basis for Processing"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We process Personal Information with your consent, or for other lawful purposes permitted under Applicable Law, such as complying with a legal obligation. Where you voluntarily provide information for a specific purpose, such as bank details for a cashback withdrawal, we use it for that purpose."
          }
        ]
      },
      {
        "type": "h3",
        "text": "7.4 Limits on use"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We will process Personal Information only for legitimate and disclosed purposes, subject to Applicable Law. If we wish to use Personal Information for a new purpose that is not compatible with those described here, we will update this Privacy Policy and, where Applicable Law requires, seek your consent first."
          }
        ]
      },
      {
        "type": "h3",
        "text": "7.5 Aggregated and anonymised information"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We may combine information into an aggregated or anonymised form that does not identify any individual, for example to understand which offers are popular or how the Platform is used. Such information is not Personal Information."
          }
        ]
      }
    ]
  },
  {
    "number": 8,
    "title": "Sharing and Disclosure of Personal Information",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We do not sell your Personal Information to third parties. We may share limited information where necessary to operate TheCashton and provide the Services, and only to the extent reasonably needed for the purpose concerned. The categories of recipients are described below."
          }
        ]
      },
      {
        "type": "h3",
        "text": "8.1 Affiliate networks and retailers"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "TheCashton works, or intends to work, with Affiliate Networks and Participating Retailers. Certain transaction-related information, referral identifiers and tracking information may be shared with or received from them. This is done to track purchases, verify cashback eligibility and reconcile transactions."
          }
        ]
      },
      {
        "type": "h3",
        "text": "8.2 Banking and payment service providers"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Relevant bank and payment information may be used or shared with authorised banking or payment service providers when required to verify and process eligible cashback payments."
          }
        ]
      },
      {
        "type": "h3",
        "text": "8.3 Hosting and technology providers"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We may use third-party technology providers for website hosting, cloud infrastructure, database management, website security, maintenance and technical support. These providers may process Personal Information on our behalf, only to provide their services to us."
          }
        ]
      },
      {
        "type": "h3",
        "text": "8.4 Analytics or marketing providers"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Where we use analytics, advertising or marketing service providers, they may receive technical and usage information to help us understand website usage, measure campaign performance and improve the Services. We will update this Privacy Policy to describe any such providers that we use."
          }
        ]
      },
      {
        "type": "h3",
        "text": "8.5 Government and regulatory authorities"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We may disclose information when required by Applicable Law, a court order, or a lawful request from a government, regulatory or law enforcement authority. We may also disclose it where reasonably necessary to protect our legal rights, to investigate or prevent fraud, or to protect the safety of users."
          }
        ]
      },
      {
        "type": "h3",
        "text": "8.6 Business restructuring, merger or acquisition"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "If the business of TheCashton is involved in a merger, acquisition, restructuring or transfer of assets, Personal Information may be transferred to the entity concerned as part of that transaction. Any such transfer will be made in accordance with Applicable Law."
          }
        ]
      },
      {
        "type": "h3",
        "text": "8.7 Safeguards when sharing"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We expect Third Parties that process Personal Information on our behalf to maintain appropriate confidentiality and security safeguards, and to use the information only for the purposes for which it was shared."
          }
        ]
      }
    ]
  },
  {
    "number": 9,
    "title": "Confidentiality and Security",
    "blocks": [
      {
        "type": "h3",
        "text": "9.1 Confidentiality"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We treat Personal Information, and Financial Information in particular, as confidential. We use and disclose it only as described in this Privacy Policy or as required by Applicable Law."
          }
        ]
      },
      {
        "type": "h3",
        "text": "9.2 Who may access personal information"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Access to Personal Information is intended to be limited to authorised personnel and service providers who require it for legitimate business purposes, such as operating the Platform, verifying cashback, processing payments or providing support. Such persons are expected to keep the information confidential."
          }
        ]
      },
      {
        "type": "h3",
        "text": "9.3 Security practices"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We are committed to taking reasonable technical and organisational measures to protect Personal Information against unauthorised access, misuse, alteration, disclosure or loss. Depending on the nature of the information and our systems, these measures may include:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "access restrictions;"
            }
          ],
          [
            {
              "t": "text",
              "v": "authentication controls;"
            }
          ],
          [
            {
              "t": "text",
              "v": "secure data transmission;"
            }
          ],
          [
            {
              "t": "text",
              "v": "database security measures;"
            }
          ],
          [
            {
              "t": "text",
              "v": "restricted access to sensitive information; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "monitoring and security maintenance."
            }
          ]
        ]
      },
      {
        "type": "h3",
        "text": "9.4 User responsibilities"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "You also have an important role in keeping your Account secure. You should:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "keep your login credentials confidential and not share them with anyone;"
            }
          ],
          [
            {
              "t": "text",
              "v": "never share OTPs, internet banking passwords or PINs with anyone, including anyone claiming to represent TheCashton;"
            }
          ],
          [
            {
              "t": "text",
              "v": "use a strong password that you do not use on other websites;"
            }
          ],
          [
            {
              "t": "text",
              "v": "sign out after using the Platform on a shared or public device; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "keep your contact and bank details up to date."
            }
          ]
        ]
      },
      {
        "type": "h3",
        "text": "9.5 Unauthorised account access"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "If you suspect that your Account has been accessed without your permission, or that your login credentials have been compromised, please inform us promptly at "
          },
          {
            "t": "link",
            "v": "contact@astonmediaww.com",
            "href": "mailto:contact@astonmediaww.com"
          },
          {
            "t": "text",
            "v": ". We may take reasonable steps to protect your Account while we look into the matter, such as asking you to verify your identity or temporarily restricting certain actions, for example withdrawals."
          }
        ]
      },
      {
        "type": "h3",
        "text": "9.6 Third-party limitations"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "The Platform contains links to Participating Retailer websites, brands, Affiliate Networks and other external platforms. When you click these links, you may be redirected to a third-party website. Please note that:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "third-party websites operate independently of TheCashton;"
            }
          ],
          [
            {
              "t": "text",
              "v": "their privacy policies and terms may differ from ours;"
            }
          ],
          [
            {
              "t": "text",
              "v": "we do not control how external websites collect or process your information; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "any purchase, payment, return or refund made directly with a retailer is subject to that retailer’s policies."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We encourage you to review the privacy policies of third-party websites before sharing Personal Information or completing purchases."
          }
        ]
      },
      {
        "type": "h3",
        "text": "9.7 Limits of security and breaches"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "No internet-based platform or electronic storage system can guarantee absolute security. If a personal data breach occurs, we will take appropriate steps in accordance with applicable legal requirements. Where Applicable Law requires it, this may include informing affected users and the relevant authorities."
          }
        ]
      }
    ]
  },
  {
    "number": 10,
    "title": "Retention of Personal Data",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "10.1 We retain Personal Information only for as long as reasonably necessary to fulfil the purposes described in this Privacy Policy, or to comply with applicable legal, accounting, tax, regulatory and business requirements."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "10.2 Certain records may need to be retained even after an Account is closed or deleted. These include transaction, cashback, bank verification and payment records. They are retained where required by law, or where necessary to resolve outstanding transactions, disputes or claims, or to prevent fraud."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "10.3 The period for which information is kept may differ by category. It depends on the purpose for which the information was collected, any retention period prescribed by Applicable Law, and whether a transaction, dispute or claim is still open."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "10.4 When Personal Information is no longer required, we will take reasonable steps to delete or anonymise it, subject to applicable retention obligations."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "10.5 Applicable Law may require certain information to be retained for a minimum period, for purposes specified in that law. For example, from 13 May 2027, Rule 8(3) of the DPDP Rules provides for personal data, associated traffic data and other logs of Processing to be retained for at least one year from the date of Processing, for the purposes specified in the Seventh Schedule to those Rules, and to be erased afterwards unless further retention is required by law. Where such a requirement applies to our Processing, we will retain the relevant information for the required period, including after an Account is closed or deleted. Such requirements apply only to the information and purposes specified by the relevant law, and do not mean that all Personal Information is retained for a fixed period."
          }
        ]
      }
    ]
  },
  {
    "number": 11,
    "title": "Your Privacy Rights",
    "blocks": [
      {
        "type": "h3",
        "text": "11.1 Rights under the current legal framework"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Under the SPDI Rules, to the extent they apply, you may:"
          }
        ]
      },
      {
        "type": "ol",
        "items": [
          [
            {
              "t": "text",
              "v": "on request, review the information you have provided to us, and ask us to correct or amend any personal information or sensitive personal data or information that is inaccurate or deficient, as far as feasible;"
            }
          ],
          [
            {
              "t": "text",
              "v": "choose not to provide information that we request, and withdraw consent you have previously given, by writing to us; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "raise a grievance about the Processing of your information, which will be handled as described in Section 16."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "If you decline to provide information or withdraw consent, we may be unable to provide the Services for which that information was sought, for example cashback withdrawals."
          }
        ]
      },
      {
        "type": "h3",
        "text": "11.2 Rights under the DPDP Act from 13 May 2027"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "The rights of individuals under the DPDP Act are scheduled to come into force on 13 May 2027 (see Section 3.3). They are not yet enforceable. From that date, and subject to the conditions and exceptions in the DPDP Act and the DPDP Rules, you may have the right to:"
          }
        ]
      },
      {
        "type": "ol",
        "items": [
          [
            {
              "t": "text",
              "v": "obtain a summary of your Personal Data being processed and of the Processing activities, and related information (Section 11 of the DPDP Act);"
            }
          ],
          [
            {
              "t": "text",
              "v": "request correction, completion, updating and erasure of your Personal Data (Section 12);"
            }
          ],
          [
            {
              "t": "text",
              "v": "have your grievances addressed through our grievance redressal mechanism (Section 13);"
            }
          ],
          [
            {
              "t": "text",
              "v": "nominate another individual to exercise your rights in the event of your death or incapacity (Section 14); and"
            }
          ],
          [
            {
              "t": "text",
              "v": "withdraw consent, with the same ease with which it was given (Section 6(4))."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We intend to update this Privacy Policy to explain how these rights can be exercised as they come into force."
          }
        ]
      },
      {
        "type": "h3",
        "text": "11.3 How to exercise your rights"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "You may submit privacy-related requests by writing to "
          },
          {
            "t": "link",
            "v": "contact@astonmediaww.com",
            "href": "mailto:contact@astonmediaww.com"
          },
          {
            "t": "text",
            "v": ". Where available, you may also update certain details, such as your name, email address, mobile number and bank details, directly in your Account settings."
          }
        ]
      },
      {
        "type": "h3",
        "text": "11.4 Verification of requests"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We may request reasonable information to verify your identity before acting on a request. This helps protect your Account from requests made by someone else."
          }
        ]
      },
      {
        "type": "h3",
        "text": "11.5 Limits on requests"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Certain information may need to be retained to comply with legal obligations or to resolve pending financial transactions, disputes or claims. Where we cannot fully meet a request for this reason, we will explain why, to the extent Applicable Law permits."
          }
        ]
      },
      {
        "type": "h3",
        "text": "11.6 Escalation"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "We encourage you to contact us first, so that we can try to resolve your concern (see Section 16). The DPDP Act provides that an individual must first use the grievance redressal mechanism of the Data Fiduciary before approaching the Data Protection Board of India. Complaints to the Data Protection Board about the matters covered by the provisions scheduled for 13 May 2027 will be possible only once those provisions, and the related powers of the Data Protection Board, have come into force. Any other remedy available under Applicable Law at the relevant time remains unaffected."
          }
        ]
      }
    ]
  },
  {
    "number": 12,
    "title": "Children’s and Minors’ Privacy",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "TheCashton is not intended to encourage children to independently share personal or financial information through the Platform. Under the Digital Personal Data Protection Act, 2023, a “child” is an individual who has not completed eighteen years of age."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Where Applicable Law requires verifiable consent from a parent or lawful guardian before a child’s Personal Information is processed, we will follow the relevant legal requirements."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Parents and lawful guardians who believe that a child has provided Personal Information to us may contact us at "
          },
          {
            "t": "link",
            "v": "contact@astonmediaww.com",
            "href": "mailto:contact@astonmediaww.com"
          },
          {
            "t": "text",
            "v": "."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "If we become aware that Personal Information has been collected in circumstances that violate applicable requirements, we will take appropriate steps to address the issue. This may include deleting the information."
          }
        ]
      }
    ]
  },
  {
    "number": 13,
    "title": "Consent to This Privacy Policy",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "13.1 This Privacy Policy explains how we process Personal Information. Reading this Privacy Policy, or accessing or using the Platform, does not by itself amount to your consent to any Processing for which Applicable Law requires consent."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "13.2 Wherever Applicable Law requires consent, we will obtain your separate, affirmative consent at the relevant point, through a clear action such as ticking a box or selecting an option, before the Processing begins. For example, this may apply when you create an Account, submit bank or PAN details, or sign up for promotional communications. Silence, inactivity or continued use of the Platform will not be treated as consent where Applicable Law requires a clear affirmative action."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "13.3 You may withdraw consent you have given at any time, as described in Section 6.8. Withdrawal does not affect the lawfulness of Processing carried out before it."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "13.4 If you do not agree with this Privacy Policy, please do not use the Platform or provide your Personal Information to us."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "13.5 "
          },
          {
            "t": "bold",
            "v": "Notices at the point of collection."
          },
          {
            "t": "text",
            "v": " From 13 May 2027, when the notice and consent provisions of the DPDP Act and Rule 3 of the DPDP Rules come into force, this Privacy Policy will not by itself replace the separate notices and consent actions required by law. Where consent is the basis for Processing, we will give you a separate notice at the relevant point of collection, for example when you create an Account or submit bank or PAN details. The notice will be understandable independently of other information, itemise the Personal Data concerned, state the specified purpose, and provide the means to withdraw consent, exercise your rights and make a complaint to the Data Protection Board of India."
          }
        ]
      }
    ]
  },
  {
    "number": 14,
    "title": "Cookies and Affiliate Tracking",
    "blocks": [
      {
        "type": "h3",
        "text": "14.1 Why tracking is needed"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "To provide cashback, a purchase made through the Platform has to be attributed to TheCashton and to your Account. TheCashton works, or intends to work, with Affiliate Networks and Participating Retailers to track eligible shopping activities and cashback transactions."
          }
        ]
      },
      {
        "type": "h3",
        "text": "14.2 How a purchase is attributed"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "A typical cashback journey works as follows:"
          }
        ]
      },
      {
        "type": "ol",
        "items": [
          [
            {
              "t": "text",
              "v": "You select a coupon, deal or store on the Platform and click its Tracking Link."
            }
          ],
          [
            {
              "t": "text",
              "v": "You are redirected to the Participating Retailer’s website. The Tracking Link, together with Cookies, referral identifiers and click identifiers, identifies the visit as having come from TheCashton."
            }
          ],
          [
            {
              "t": "text",
              "v": "You complete a purchase on the retailer’s website, within the same tracked shopping journey."
            }
          ],
          [
            {
              "t": "text",
              "v": "The Participating Retailer or Affiliate Network records the purchase and reports it to us with transaction information, such as the order ID, purchase date, order value and status."
            }
          ],
          [
            {
              "t": "text",
              "v": "We match the reported transaction to your Account and show the cashback in your Wallet."
            }
          ],
          [
            {
              "t": "text",
              "v": "The cashback status is updated as the retailer or Affiliate Network confirms, adjusts, cancels or rejects the transaction."
            }
          ]
        ]
      },
      {
        "type": "h3",
        "text": "14.3 Tracking technologies"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "The technologies used may include:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "Cookies;"
            }
          ],
          [
            {
              "t": "text",
              "v": "Tracking Links;"
            }
          ],
          [
            {
              "t": "text",
              "v": "referral identifiers;"
            }
          ],
          [
            {
              "t": "text",
              "v": "click identifiers;"
            }
          ],
          [
            {
              "t": "text",
              "v": "session information; and"
            }
          ],
          [
            {
              "t": "text",
              "v": "other affiliate attribution technologies."
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Some of these technologies are placed or read by Participating Retailers and Affiliate Networks on their own websites, under their own privacy policies."
          }
        ]
      },
      {
        "type": "h3",
        "text": "14.4 Cashback statuses"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "The Wallet may show your cashback earnings, available balance and transaction history. Cashback may be shown with the following statuses:"
          }
        ]
      },
      {
        "type": "table",
        "header": [
          "Status",
          "Meaning"
        ],
        "rows": [
          [
            [
              {
                "t": "text",
                "v": "Pending"
              }
            ],
            [
              {
                "t": "text",
                "v": "The purchase has been tracked and is under review. It has not yet been confirmed by the Participating Retailer or Affiliate Network."
              }
            ]
          ],
          [
            [
              {
                "t": "text",
                "v": "Approved"
              }
            ],
            [
              {
                "t": "text",
                "v": "The purchase has been confirmed. The cashback can be withdrawn once the verification and eligibility requirements are met."
              }
            ]
          ],
          [
            [
              {
                "t": "text",
                "v": "Paid"
              }
            ],
            [
              {
                "t": "text",
                "v": "The cashback has been transferred to your verified bank account."
              }
            ]
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Any additional status used in the Wallet in future will be explained in this Privacy Policy."
          }
        ]
      },
      {
        "type": "h3",
        "text": "14.5 Changes to cashback"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Cashback amounts and statuses may change because of retailer verification, cancellation, return, refund, or the decision of the Participating Retailer or Affiliate Network under its applicable policies. Cashback shown as Pending is not a guaranteed payment. We use transaction information to maintain accurate Account records and provide cashback-related services."
          }
        ]
      },
      {
        "type": "h3",
        "text": "14.6 Tracking is not guaranteed"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "Cashback tracking is not guaranteed for every purchase, because it depends on the tracking conditions of the Participating Retailer and Affiliate Network. Tracking may fail, for example, if you:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "text",
              "v": "disable Cookies or use incompatible browser settings;"
            }
          ],
          [
            {
              "t": "text",
              "v": "use ad blockers or privacy tools that interfere with Tracking Links;"
            }
          ],
          [
            {
              "t": "text",
              "v": "switch devices or browsers during the shopping journey; or"
            }
          ],
          [
            {
              "t": "text",
              "v": "do not complete the purchase through the tracked shopping journey."
            }
          ]
        ]
      },
      {
        "type": "h3",
        "text": "14.7 Managing Cookies"
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "You can manage, block or delete Cookies through your browser settings. However, certain Platform features and cashback tracking may then be affected."
          }
        ]
      }
    ]
  },
  {
    "number": 15,
    "title": "Amendments or Changes to the Privacy Policy",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "15.1 We may update or modify this Privacy Policy from time to time. Changes may reflect developments in our business operations, Platform features, technology, Third-Party services or Applicable Law, including provisions of the Digital Personal Data Protection Act, 2023 and the rules made under it as they come into force."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "15.2 Any updated version will be published on this page with a revised effective date. We encourage you to review this page periodically to stay informed about how your information is handled."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "15.3 Where required by Applicable Law, we will provide additional notice of, or obtain your consent for, material changes in data Processing."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "15.4 Continued use of the Platform after an updated version is published does not by itself amount to consent to any new Processing activity. Where an update introduces a new purpose, or a material change for which Applicable Law requires consent, we will seek your separate affirmative consent before that Processing begins."
          }
        ]
      }
    ]
  },
  {
    "number": 16,
    "title": "Address for Privacy Questions and Grievance Redressal",
    "blocks": [
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "16.1 If you have any questions, concerns, complaints or requests regarding this Privacy Policy or the handling of your Personal Information, please contact us:"
          }
        ]
      },
      {
        "type": "ul",
        "items": [
          [
            {
              "t": "bold",
              "v": "Platform:"
            },
            {
              "t": "text",
              "v": " TheCashton"
            }
          ],
          [
            {
              "t": "bold",
              "v": "Operated by:"
            },
            {
              "t": "text",
              "v": " Aston Media"
            }
          ],
          [
            {
              "t": "bold",
              "v": "Website:"
            },
            {
              "t": "text",
              "v": " "
            },
            {
              "t": "link",
              "v": "https://thecashton.com",
              "href": "https://thecashton.com"
            }
          ],
          [
            {
              "t": "bold",
              "v": "Company website:"
            },
            {
              "t": "text",
              "v": " "
            },
            {
              "t": "link",
              "v": "https://astonmediaww.com",
              "href": "https://astonmediaww.com"
            }
          ],
          [
            {
              "t": "bold",
              "v": "Email:"
            },
            {
              "t": "text",
              "v": " "
            },
            {
              "t": "link",
              "v": "contact@astonmediaww.com",
              "href": "mailto:contact@astonmediaww.com"
            }
          ],
          [
            {
              "t": "bold",
              "v": "Office address:"
            },
            {
              "t": "text",
              "v": " Emaar Digital Greens, Tower B, Sector 61, Golf Course Extension Road, Gurugram, Haryana – 122011, India"
            }
          ]
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "16.2 "
          },
          {
            "t": "bold",
            "v": "Grievance Officer."
          },
          {
            "t": "text",
            "v": " Grievances relating to the Processing of Personal Information may be addressed to our Grievance Officer at "
          },
          {
            "t": "link",
            "v": "contact@astonmediaww.com",
            "href": "mailto:contact@astonmediaww.com"
          },
          {
            "t": "text",
            "v": ", or in writing at the office address in Section 16.1."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "16.3 "
          },
          {
            "t": "bold",
            "v": "Contact person under the DPDP Act."
          },
          {
            "t": "text",
            "v": " From 13 May 2027, when the relevant DPDP Rules come into force, we will publish the business contact information of a person who can answer questions about the Processing of Personal Data on our behalf, and will state it in our responses to requests about your rights."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "16.4 To help us respond, please include your name, the email address or mobile number linked to your Account (if any), and a clear description of your question, request or grievance. For a missing cashback, please also include the retailer name, order ID and purchase date."
          }
        ]
      },
      {
        "type": "p",
        "runs": [
          {
            "t": "text",
            "v": "16.5 "
          },
          {
            "t": "bold",
            "v": "Timelines for grievances."
          },
          {
            "t": "text",
            "v": " Where the SPDI Rules apply, the Grievance Officer will redress grievances expeditiously, and within one month from the date of receipt of the grievance. From 13 May 2027, grievances under the DPDP Act will be responded to within the period prescribed by the DPDP Rules, which is a reasonable period not exceeding ninety days. Where both requirements apply to the same grievance, we will meet the shorter period."
          }
        ]
      }
    ]
  }
];

export const sectionId = (number: number) => `section-${number}`;
