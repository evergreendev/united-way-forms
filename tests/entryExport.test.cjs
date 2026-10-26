const assert = require("node:assert/strict");
const {test} = require("node:test");
const {readFileSync} = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const ExcelJS = require("exceljs");

// Load the TypeScript helper with the project's existing compiler on any supported Node version.
const filename = path.resolve(__dirname, "../app/admin/entries/entryExport.ts");
const compiled = new Module(filename, module);
compiled.filename = filename;
compiled.paths = module.paths;
compiled._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2020},
}).outputText, filename);
const {createEntryWorkbook} = compiled.exports;

function entry(overrides = {}) {
    return {
        Company_Name: 'Example, "Company"',
        Zip: "00501",
        Donation_Community: "Example Area",
        Amount_Per_Pay_Period: "0",
        Number_of_Pay_Periods_Per_Year: "0",
        Dollar_A_Day: "",
        Hourly_Rate_of_Pay: "0",
        "Check/Cash_Amount": "",
        Billing_Amount: null,
        Automatic_Bank_Withdrawl_Amount: "0",
        Credit_Card_Amount: "0",
        authorization: "Authorized by user",
        List_Name_In_Leadership_Directory: 1,
        Leadership_Directory_Name: "=SUM(A1:A2)",
        ...overrides,
    };
}

function column(sheet, name) {
    return sheet.getRow(1).values.indexOf(name);
}

test("serialized XLSX preserves numeric currency totals, cents, and literal text", async () => {
    const workbook = createEntryWorkbook([
        entry({Amount_Per_Pay_Period: "14.47", Number_of_Pay_Periods_Per_Year: "26"}),
        entry({"Check/Cash_Amount": "0.10", Credit_Card_Amount: "0.20"}),
        entry(),
    ]);
    const reopened = new ExcelJS.Workbook();
    await reopened.xlsx.load(await workbook.xlsx.writeBuffer());
    const sheet = reopened.getWorksheet("Pledges");
    const totalColumn = column(sheet, "Entry Total Donations");
    for (const [row, amount] of [[2, 376.22], [3, 0.3], [4, 0], [6, 376.52]]) {
        const cell = sheet.getRow(row).getCell(totalColumn);
        assert.equal(cell.type, ExcelJS.ValueType.Number);
        assert.equal(cell.value, amount);
        assert.equal(cell.numFmt, '"$"#,##0.00');
    }
    assert.equal(sheet.getRow(2).getCell(column(sheet, "Zip")).value, "00501");
    assert.equal(sheet.getRow(2).getCell(column(sheet, "Company Name")).value, 'Example, "Company"');
    const nameCell = sheet.getRow(2).getCell(column(sheet, "Leadership Directory Name"));
    assert.equal(nameCell.type, ExcelJS.ValueType.String);
    assert.equal(nameCell.value, "=SUM(A1:A2)");
    assert.ok(column(sheet, "Area Designation") > 0);
    assert.equal(sheet.getRow(2).getCell(column(sheet, "I Wish To Remain Anonymous")).value, "NO");
});

test("all donation methods are annualized and their footer totals agree", () => {
    const sheet = createEntryWorkbook([entry({
        Amount_Per_Pay_Period: "10.25", Number_of_Pay_Periods_Per_Year: "24",
        Dollar_A_Day: "yes", Hourly_Rate_of_Pay: "20.50", "Check/Cash_Amount": "15.25",
        Billing_Amount: "100", Automatic_Bank_Withdrawl_Amount: "5.50", Credit_Card_Amount: "25.75",
    })]).getWorksheet("Pledges");
    const footer = sheet.getRow(4);
    for (const [header, amount] of [
        ["Number of Pay Periods Per Year", 246], ["Dollar A Day", 365],
        ["Hourly Rate of Pay", 246], ["Check/Cash Amount", 15.25],
        ["Billing Amount", 100], ["Automatic Bank Withdrawl Amount", 66],
        ["Credit Card Amount", 25.75], ["Entry Total Donations", 1064],
    ]) assert.equal(footer.getCell(column(sheet, header)).value, amount);
    assert.equal(sheet.getRow(2).getCell(column(sheet, "Entry Total Donations")).value, 1064);
});

test("the reported floating-point amount is exported as exactly 376.20", async () => {
    assert.equal(31.35 * 12, 376.20000000000005);
    const workbook = createEntryWorkbook([entry({Hourly_Rate_of_Pay: "31.35"})]);
    const reopened = new ExcelJS.Workbook();
    await reopened.xlsx.load(await workbook.xlsx.writeBuffer());
    const sheet = reopened.getWorksheet("Pledges");
    const totalColumn = column(sheet, "Entry Total Donations");
    assert.equal(sheet.getRow(2).getCell(totalColumn).value, 376.2);
    assert.equal(sheet.getRow(4).getCell(totalColumn).value, 376.2);
});

test("totals do not depend on source field order and only include supplied entries", () => {
    const first = entry({Amount_Per_Pay_Period: "14.47", Number_of_Pay_Periods_Per_Year: "26"});
    const second = entry({Amount_Per_Pay_Period: "14.475", Number_of_Pay_Periods_Per_Year: "26"});
    const reversed = Object.fromEntries(Object.entries(second).reverse());
    const sheet = createEntryWorkbook([reversed]).getWorksheet("Pledges");
    const totalColumn = column(sheet, "Entry Total Donations");
    assert.equal(sheet.getRow(2).getCell(totalColumn).value, 376.35);
    assert.equal(sheet.getRow(4).getCell(totalColumn).value, 376.35);
    const all = createEntryWorkbook([first, second]).getWorksheet("Pledges");
    assert.equal(all.getRow(5).getCell(column(all, "Entry Total Donations")).value, 752.57);
});

test("empty exports and missing or invalid amounts are handled", () => {
    assert.equal(createEntryWorkbook([]).getWorksheet("Pledges").rowCount, 0);
    const sheet = createEntryWorkbook([entry({
        Amount_Per_Pay_Period: "NO", Hourly_Rate_of_Pay: undefined,
        "Check/Cash_Amount": "invalid", Credit_Card_Amount: Infinity,
    })]).getWorksheet("Pledges");
    assert.equal(sheet.getRow(2).getCell(column(sheet, "Entry Total Donations")).value, 0);
});
