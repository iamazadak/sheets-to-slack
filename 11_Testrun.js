function testSendToInterakt() {
    const sheet = SpreadsheetApp.getActiveSheet();

    // Change row number as needed (Row 1 = 1)
    const testRow = 2;                    // ← Change this number

    const rowData = sheet.getRange(testRow, 1, 1, 20).getValues()[0];  // Get up to column T

    console.log(`Testing Row ${testRow} data:`, rowData);

    if (rowData.every(cell => cell === "" || cell === null)) {
        console.log("Row is empty!");
        return;
    }

    const success = API.sendLead(rowData, sheet.getName(), testRow);

    console.log(`Send Result for Row ${testRow}:`, success ? "SUCCESS" : "FAILED");
}