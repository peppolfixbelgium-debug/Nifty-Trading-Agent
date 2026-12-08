export type FinancialMetric = {
  label: string;
  values: string[];
  note?: string;
};

export type BalanceSheetItem = {
  label: string;
  value: string;
  note?: string;
};

export type IpoFinancialProfile = {
  issuerLabel: string;
  periodLabel: string;
  peerPriceDate?: string;
  sourceLabel: string;
  sourceUrl: string;
  peerNote?: string;
  metrics: FinancialMetric[];
  peers: string[];
  balanceSheet: BalanceSheetItem[];
};

export const financialProfiles: Record<string, IpoFinancialProfile> = {
  "jio-platforms": {
    issuerLabel: "Jio Platforms",
    periodLabel: "FY ended 31 Mar 2026; balance sheet updated to Jun 2026 where noted",
    peerPriceDate: "13 Oct 2026",
    sourceLabel: "RHP financials study",
    sourceUrl: "https://newboard.in/ipo/jio-platforms",
    peerNote: "The offer document names Bharti Airtel and Vodafone Idea as scaled listed connectivity peers. Business mix differs, and Jio's reported net debt excludes deferred spectrum payments and leases that peers may include; leverage is therefore not directly comparable.",
    peers: ["Bharti Airtel", "Vodafone Idea"],
    metrics: [
      { label: "Revenue from operations · FY26", values: ["₹1,46,885.3 cr", "₹2,10,972.8 cr", "₹44,873.0 cr"] },
      { label: "Revenue CAGR · FY24–FY26", values: ["15.8%", "—", "—"], note: "CAGR supplied for the issuer only in the captured source." },
      { label: "EBITDA margin · FY26", values: ["51.91%", "—", "—"] },
      { label: "Profit after tax · FY26", values: ["₹30,049.1 cr", "—", "—"] },
      { label: "Diluted EPS", values: ["₹33.59", "₹44.37", "₹3.21"] },
      { label: "P/E at reference price", values: ["34.3×", "40.71×", "3.99×"], note: "Issuer valuation uses the ₹1,119 upper offer band. Peer prices use 13 Oct 2026 closes." },
      { label: "Return on net worth", values: ["9.42%", "20.32%", "N/M"] },
      { label: "Net asset value per share", values: ["₹373.66", "₹244.60", "-₹3.30"] }
    ],
    balanceSheet: [
      { label: "Total borrowings · Mar 2026", value: "₹70,781.0 cr" },
      { label: "Cash & marketable securities · Mar 2026", value: "₹43,201.8 cr" },
      { label: "Net debt · company measure · Mar 2026", value: "₹27,579.2 cr", note: "Excludes deferred spectrum payments and lease liabilities." },
      { label: "Deferred spectrum liabilities · Mar 2026", value: "₹1,04,513.7 cr", note: "Material obligation; review separately from the company's net-debt figure." },
      { label: "Operating cash flow · FY26", value: "₹77,556.3 cr" },
      { label: "Total equity · Jun 2026", value: "₹3,44,891.9 cr" },
      { label: "Net debt / EBITDA · FY26", value: "0.36×", note: "Company-defined leverage measure; not directly comparable with peers." }
    ]
  },
  "tonbo-imaging": {
    issuerLabel: "Tonbo Imaging",
    periodLabel: "FY26 issuer financials; peer reference prices as at 7 Oct 2026",
    peerPriceDate: "7 Oct 2026",
    sourceLabel: "RHP financials study",
    sourceUrl: "https://newboard.in/ipo/tonbo-imaging",
    peerNote: "The peer set is the set named in the offer document. Scale and product mix differ, especially for Bharat Electronics; compare margins and valuation alongside business concentration and cash conversion.",
    peers: ["Paras Defence", "Data Patterns", "Astra Microwave", "Zen Technologies", "Bharat Electronics"],
    metrics: [
      { label: "Revenue · FY26", values: ["₹362.6 cr", "₹476.6 cr", "₹924.8 cr", "₹1,162.8 cr", "₹687.7 cr", "₹27,610.1 cr"] },
      { label: "Diluted EPS", values: ["₹8.88", "₹10.93", "₹48.47", "₹20.27", "₹21.52", "₹8.29"] },
      { label: "P/E at reference price", values: ["78.8×", "117.74×", "87.29×", "83.92×", "73.44×", "45.70×"], note: "Issuer based on the ₹700 upper offer band; peers at 7 Oct 2026 closing prices." },
      { label: "EBITDA margin · FY26", values: ["28.85%", "26.00%", "40.12%", "28.70%", "48.37%", "—"] },
      { label: "Net asset value per share", values: ["₹96.57", "₹90.02", "₹310.08", "₹138.46", "₹209.22", "₹32.82"] }
    ],
    balanceSheet: [
      { label: "Borrowings · Mar 2026", value: "₹116.1 cr" },
      { label: "Cash & bank balances · Mar 2026", value: "₹38.6 cr" },
      { label: "Net debt / EBITDA · FY26", value: "0.7×", note: "Company-reported measure." },
      { label: "Working-capital days · FY26", value: "517 days", note: "High working-capital intensity can absorb cash even when accounting profit is positive." },
      { label: "Bank guarantees · Jun 2026", value: "₹78.9 cr", note: "Reported contingent liability / guarantee exposure." },
      { label: "Operating cash flow", value: "Negative in recent years", note: "Review the multi-year cash-flow statement and working-capital movement in the RHP." }
    ]
  },
  "zetwerk": {
    issuerLabel: "Zetwerk Manufacturing Businesses",
    periodLabel: "FY26 financials; selected debt and liquidity disclosures through Aug 2026",
    sourceLabel: "RHP financials study",
    sourceUrl: "https://newboard.in/ipo/zetwerk-manufacturing-businesses",
    peerNote: "The prospectus states that it has no directly comparable listed companies and names no listed peers. This panel deliberately does not invent a peer median. Adjacent industrial companies would be reference points only, not true peers.",
    peers: [],
    metrics: [
      { label: "Revenue · FY26", values: ["₹15,913.3 cr"] },
      { label: "Revenue growth · FY24–FY26", values: ["13.4%"] },
      { label: "Adjusted EBITDA margin · FY26", values: ["2.65%"] },
      { label: "Profit after tax · FY26", values: ["-₹964.4 cr"] },
      { label: "Diluted EPS", values: ["-₹6.69"] },
      { label: "P/E at upper offer band", values: ["N/M · loss-making"] },
      { label: "Price / FY26 revenue", values: ["1.6×"] },
      { label: "Return on net worth · FY26", values: ["-21.1%"] },
      { label: "Net asset value per share", values: ["₹31.26"] }
    ],
    balanceSheet: [
      { label: "Borrowings · Mar 2026", value: "₹1,936.2 cr" },
      { label: "Cash, deposits & investments · Mar 2026", value: "₹3,338.8 cr" },
      { label: "Operating cash flow · FY26", value: "-₹681.5 cr" },
      { label: "Net debt / adjusted EBITDA · FY26", value: "2.6×", note: "Company-defined adjusted EBITDA basis." },
      { label: "Consolidated indebtedness · Aug 2026", value: "₹5,208.1 cr", note: "Includes ₹1,841.8 cr of non-fund-based facilities such as guarantees; this is broader than drawn borrowings." },
      { label: "Net loss · continuing operations · FY26", value: "-₹964.4 cr", note: "FY26 also includes a separate loss from discontinued operations; review the RHP for the full reconciliation." }
    ]
  },
  "sahajanand-medical": {
    issuerLabel: "Sahajanand Medical Technologies",
    periodLabel: "FY26 issuer financials; peer reference prices as at 6 Oct 2026",
    peerPriceDate: "6 Oct 2026",
    sourceLabel: "RHP financials study",
    sourceUrl: "https://newboard.in/ipo/sahajanand-medical-technologies",
    peerNote: "The prospectus names Poly Medicure and Laxmi Dental. Neither is a perfect product match for cardiovascular stents, so interpret valuation with the differences in product mix and profitability in mind.",
    peers: ["Poly Medicure", "Laxmi Dental"],
    metrics: [
      { label: "Revenue · FY26", values: ["₹1,210.5 cr", "₹1,875.3 cr", "₹277.9 cr"] },
      { label: "Diluted EPS", values: ["₹6.48", "₹31.75", "₹5.26"] },
      { label: "P/E at reference price", values: ["53.6×", "51.40×", "36.35×"], note: "Issuer uses the upper offer price; peer prices are dated 6 Oct 2026." },
      { label: "Profit margin · FY26", values: ["5.71%", "16.10%", "10.41%"], note: "Margin measure as cited in the offer-document peer comparison." },
      { label: "EBITDA margin · FY26", values: ["14.10%", "24.40%", "15.62%"] },
      { label: "Return on net worth", values: ["10.60%", "10.37%", "11.91%"] }
    ],
    balanceSheet: [
      { label: "Net worth attributable to owners · Mar 2026", value: "₹695.5 cr" },
      { label: "Total borrowings · Jun 2026", value: "₹320.6 cr", note: "Consolidated reported borrowings; see RHP for entity-level breakdown." },
      { label: "Net debt / EBITDA", value: "1.1×" },
      { label: "Operating cash flow · FY26", value: "₹105.2 cr" },
      { label: "Contingent liabilities", value: "₹10.8 cr" },
      { label: "International customers · FY26", value: "73.9% of revenue", note: "Commercial concentration / foreign-market exposure is relevant alongside the balance sheet." }
    ]
  },
  "bonfiglioli-transmissions": {
    issuerLabel: "Bonfiglioli Transmissions",
    periodLabel: "Issuer FY ended 31 Dec 2025; peer fiscal periods vary; liquidity data through Jun 2026",
    peerPriceDate: "28 Sep 2026",
    sourceLabel: "IPO financial comparison",
    sourceUrl: "https://www.ipo360.in/company/bonfiglioli-transmissions-limited-ipo",
    peerNote: "The issuer reports a December year-end while some listed peers report March year-end; peer figures are not perfectly aligned by reporting date.",
    peers: ["Elecon Engineering", "Shanthi Gears", "Schaeffler India", "Timken India"],
    metrics: [
      { label: "Revenue · issuer FY25 / peers FY26", values: ["₹2,013.53 cr", "₹2,366.05 cr", "₹518.72 cr", "₹9,685.85 cr", "₹3,478.03 cr"] },
      { label: "Profit after tax", values: ["₹237.87 cr", "₹341.15 cr", "₹76.66 cr", "₹1,150.35 cr", "₹414.89 cr"] },
      { label: "EPS", values: ["₹12.65", "₹15.20", "₹9.99", "₹73.60", "₹55.16"] },
      { label: "P/E at reference price", values: ["46.32×", "31.63×", "63.39×", "53.74×", "57.66×"], note: "Issuer uses ₹586 upper offer band; peer prices use 28 Sep 2026 closes." },
      { label: "EBITDA margin", values: ["18.41%", "22.11%", "20.03%", "18.20%", "18.18%"] },
      { label: "PAT margin", values: ["11.76%", "13.94%", "14.24%", "11.70%", "11.83%"] },
      { label: "Return on net worth", values: ["23.96%", "14.81%", "17.42%", "19.02%", "13.68%"] },
      { label: "Net asset value per share", values: ["₹52.82", "₹102.65", "₹57.36", "₹386.94", "₹403.31"] }
    ],
    balanceSheet: [
      { label: "Total assets · Dec 2025", value: "₹1,439.46 cr" },
      { label: "Total equity · Dec 2025", value: "₹992.99 cr" },
      { label: "Borrowings · Dec 2025", value: "₹0.00 cr", note: "Reported year-end figure; verify current facilities in the latest filing." },
      { label: "Cash & bank balances · Dec 2025", value: "₹163.20 cr" },
      { label: "Operating cash flow · FY25", value: "₹187.68 cr" },
      { label: "Cash conversion cycle", value: "90 days", note: "Inventory days: 93; receivable days: 94, based on the published KPI table." }
    ]
  }
};

