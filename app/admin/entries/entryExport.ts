import ExcelJS from "exceljs";

type ExportEntry = Record<string, unknown>;

const donationKeys = [
    "Number_of_Pay_Periods_Per_Year",
    "Dollar_A_Day",
    "Hourly_Rate_of_Pay",
    "Check/Cash_Amount",
    "Billing_Amount",
    "Automatic_Bank_Withdrawl_Amount",
    "Credit_Card_Amount",
];
const totalKey = "Entry_Total_Donations";
const anonymousKey = "I_Wish_To_Remain_Anonymous";
const currencyFormat = '"$"#,##0.00';

function numberValue(value: unknown): number {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
}

// Accumulate rounded cents so the footer agrees with the displayed entry totals.
function donationCents(entry: ExportEntry): Record<string, number> {
    const cents = (amount: number) => Math.round((amount + Number.EPSILON) * 100);
    return {
        Number_of_Pay_Periods_Per_Year: cents(numberValue(entry.Amount_Per_Pay_Period) * numberValue(entry.Number_of_Pay_Periods_Per_Year)),
        Dollar_A_Day: entry.Dollar_A_Day ? 36500 : 0,
        Hourly_Rate_of_Pay: cents(numberValue(entry.Hourly_Rate_of_Pay) * 12),
        "Check/Cash_Amount": cents(numberValue(entry["Check/Cash_Amount"])),
        Billing_Amount: cents(numberValue(entry.Billing_Amount)),
        Automatic_Bank_Withdrawl_Amount: cents(numberValue(entry.Automatic_Bank_Withdrawl_Amount) * 12),
        Credit_Card_Amount: cents(numberValue(entry.Credit_Card_Amount)),
    };
}

export function createEntryWorkbook(entries: ExportEntry[]) {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Pledges");
    if (!entries.length) return workbook;

    const keys = Object.keys(entries[0]);
    const lastDonationIndex = keys.reduce((last, key, index) => donationKeys.includes(key) ? index : last, -1);
    keys.splice(lastDonationIndex + 1, 0, totalKey);
    keys.push(anonymousKey);

    worksheet.columns = keys.map(key => ({
        header: key === "Donation_Community" ? "Area Designation" : key.replaceAll("_", " "),
        key,
        width: Math.min(45, Math.max(18, key.length + 2)),
    }));
    worksheet.getColumn(totalKey).numFmt = currencyFormat;
    worksheet.getRow(1).font = {bold: true};
    worksheet.views = [{state: "frozen", ySplit: 1}];
    worksheet.autoFilter = {from: {row: 1, column: 1}, to: {row: entries.length + 1, column: keys.length}};

    const totals: Record<string, number> = Object.fromEntries(donationKeys.map(key => [key, 0]));
    let grandTotalCents = 0;

    for (const entry of entries) {
        const amounts = donationCents(entry);
        const entryTotalCents = Object.values(amounts).reduce((sum, amount) => sum + amount, 0);
        grandTotalCents += entryTotalCents;
        for (const key of donationKeys) totals[key] += amounts[key];

        worksheet.addRow(keys.map(key => {
            if (key === totalKey) return entryTotalCents / 100;
            if (key === anonymousKey) return !entry.List_Name_In_Leadership_Directory ? "YES" : "NO";
            if (key === "List_Name_In_Leadership_Directory") return entry[key] === 1 ? "YES" : "NO";
            if (key === "Leadership_Directory_Name") return entry[key] ? String(entry[key]) : "";
            // Keep identifiers, ZIP codes and user-entered text as literal text.
            return entry[key] ? String(entry[key]) : "NO";
        }));
    }

    worksheet.addRow([]);
    const footer = worksheet.addRow(keys.map((key, index) => {
        if (key === totalKey) return grandTotalCents / 100;
        if (donationKeys.includes(key)) return totals[key] / 100;
        return index === 0 ? "TOTAL:" : null;
    }));
    footer.font = {bold: true};
    for (const key of [...donationKeys, totalKey]) {
        if (keys.includes(key)) footer.getCell(keys.indexOf(key) + 1).numFmt = currencyFormat;
    }

    return workbook;
}
