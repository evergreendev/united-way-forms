"use client"
import DataTable from "@/app/components/DataTableBase";
import {useCallback, useEffect, useMemo, useState} from "react";
import {archiveEntry, deleteEntry} from "@/app/db";
import {useRouter} from 'next/navigation'
import {useSearchParams} from "next/navigation";
import {TableColumn} from "react-data-table-component";
import {IEntriesWithCompanyName} from "@/app/admin/entries/page";


const EntryTable = ({entryData, companyFilterOption, showArchived}: {
    entryData: IEntriesWithCompanyName[],
    companyFilterOption: { name: string, id: string }[],
    showArchived: boolean
}) => {
    const [selectedRows, setSelectedRows] = useState<any>([]);
    const [data, setData] = useState<any>([]);
    const handleRowSelected = (selectedRows: any) => {
        setSelectedRows(selectedRows);
    }
    const router = useRouter();
    const searchParams = useSearchParams();
    const contextActions = useMemo(() => {
        const handleDelete = async () => {
            for (const row of selectedRows.selectedRows) {
                await deleteEntry(row.id);
            }
            router.refresh();
        };
        const handleArchive = async (archived: boolean) => {
            for (const row of selectedRows.selectedRows) {
                await archiveEntry(row.id, archived);
            }
            router.refresh();
        };

        const selected = selectedRows.selectedRows || [];
        const hasArchivedRows = selected.some((row: IEntriesWithCompanyName) => row.archived);

        return <div className="flex gap-2">
            {
                hasArchivedRows ?
                    <button key="restore" onClick={() => handleArchive(false)}
                            className="bg-blue-900 hover:bg-blue-800 px-8 py-2 text-white">
                        Restore
                    </button>
                    : <button key="archive" onClick={() => handleArchive(true)}
                              className="bg-slate-700 hover:bg-slate-600 px-8 py-2 text-white">
                        Archive
                    </button>
            }
            <button key="delete" onClick={handleDelete} className="bg-red-600 hover:bg-red-500 px-8 py-2 text-white">
                Delete
            </button>
        </div>;
    }, [router, selectedRows]);

    const [filteredData, setFilteredData] = useState<{ [x: string]: unknown; }[]>([]);
    const [activeFilter, setActiveFilter] = useState<string | null>(null)

    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | null>(null);

    const downloadExcel = useCallback(async () => {
        if (!filteredData.length || exporting) return;
        setExporting(true);
        setExportError(null);
        try {
            const {createEntryWorkbook} = await import("../entryExport");
            const workbook = createEntryWorkbook(filteredData);
            const buffer = await workbook.xlsx.writeBuffer();
            const blob = new Blob([new Uint8Array(buffer)], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            const companyName = activeFilter ? `-${filteredData[0].Company_Name}` : "";
            link.href = url;
            link.download = `${new Date().toISOString().split("T")[0]}-uwbh-pledges${companyName}.xlsx`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) {
            console.error("Unable to export pledges", error);
            setExportError("Unable to export pledges. Please try again.");
        } finally {
            setExporting(false);
        }
    }, [activeFilter, exporting, filteredData]);

    const handleArchivedVisibilityChange = useCallback(() => {
        const params = new URLSearchParams(searchParams.toString());

        if (showArchived) {
            params.delete("showArchived");
        } else {
            params.set("showArchived", "1");
        }

        router.push(`/admin/entries${params.toString() ? `?${params.toString()}` : ""}`);
    }, [router, searchParams, showArchived]);

    const actionsMemo = useMemo(() => <div className="flex gap-2 items-center">
        <label className="flex items-center gap-2 text-sm">
            <input
                type="checkbox"
                checked={showArchived}
                onChange={handleArchivedVisibilityChange}
            />
            Show archived
        </label>
        <button className="bg-blue-900 text-white py-2 px-4 disabled:opacity-50"
                disabled={exporting || !filteredData.length} onClick={downloadExcel}>
            {exporting ? "Exporting..." : "Export Excel"}
        </button>
        {exportError && <span role="alert" className="text-red-600 text-sm">{exportError}</span>}
    </div>, [filteredData, downloadExcel, exporting, exportError, handleArchivedVisibilityChange, showArchived]);

    useEffect(() => {
        if (activeFilter === null || activeFilter === "") {
            setFilteredData(data);
            return;
        }
        setFilteredData(data.filter((entry: IEntriesWithCompanyName) => {
            return entry.company_id?.toString() === activeFilter
        }))
    }, [activeFilter, data]);

    useEffect(function () {
        const newData: { [x: string]: unknown; }[] = []
        let index = 0;

        entryData.forEach((row) => {
            newData[index] = {id: row.id};

            for (const [key, value] of Object.entries(row)) {
                switch (key) {
                    default:
                        newData[index][key] = value || ""
                }

                newData[index][key] = key === "submit_date" || key === "modified_date" ? value.toLocaleDateString() : value;
            }
            index++;
        });
        setData(newData);
        setFilteredData(newData);
    }, [entryData]);

    const firstEntry = entryData[0];

    if (!firstEntry) return <></>

    const colsFromEntry: TableColumn<unknown>[] | { name: string; selector: (row: any) => any; }[] = [];
    const seenKeys = new Set<string>();
    let index = 0;

    entryData.forEach((row) => {

        for (const key of Object.keys(row)) {
            if (seenKeys.has(key) || key == "id") continue;

            if (key === "archived") {
                colsFromEntry.push({
                    name: "Archived",
                    minWidth: "120px",
                    selector: (row: any) => row[key] ? "Yes" : "No"
                })
                seenKeys.add(key);
                continue;
            }

            if (key === "Donation_Community") {
                colsFromEntry.push({
                    name: "Area Designation",
                    minWidth: `${key.length * 12}px`,
                    selector: (row: any) => row[key]
                })
                seenKeys.add(key);
            }

            if (key === "List_Name_In_Leadership_Directory") {
                colsFromEntry.push({
                    name: key.replaceAll("_", " "),
                    minWidth: `${key.length * 12}px`,
                    selector: (row: any) => row[key] === 1 ? "Yes" : "No"
                })
            } else if(key === "Company_Name") {
                colsFromEntry.push({
                    name: key.replaceAll("_", " "),
                    minWidth: `${key.length * 32}px`,
                    selector: (row: any) => row[key]
                })
            } else {
                colsFromEntry.push({
                    name: key.replaceAll("_", " "),
                    minWidth: `${key.length * 12}px`,
                    selector: (row: any) => row[key]
                })
            }

            seenKeys.add(key);
        }
        index++;
    })

    return <DataTable
        title="Entries"
        subHeader
        defaultSortFieldId="entry_name"
        subHeaderComponent={
            companyFilterOption.length > 1 ?
                <div>
                    {
                        activeFilter ?
                            <button onClick={() => setActiveFilter(null)}
                                    className="text-xs bg-blue-50 p-1 hover:font-bold">
                                Clear Company Filters <span className="text-[8px] font-bold">x</span>
                            </button>
                            : ""
                    }
                    <select value={activeFilter || ""} onChange={(e) => {
                        if (e.target.value === "") setActiveFilter(null);
                        else setActiveFilter(e.target.value)
                    }}>
                        <option value="">Filter by company</option>
                        {
                            companyFilterOption.map(opt => {
                                return <option key={opt.id} value={opt.id}>{opt.name}</option>
                            })
                        }
                    </select>

                </div>
                : ""
        }
        highlightOnHover
        pointerOnHover
        selectableRows
        clearSelectedRows={selectedRows.length === 0}
        contextActions={contextActions}
        onSelectedRowsChange={handleRowSelected}
        onRowClicked={(row: any) => {
            router.push('/admin/entries/update/' + row.id);
        }}
        actions={actionsMemo}
        columns={colsFromEntry} data={filteredData}/>
}

export default EntryTable;
