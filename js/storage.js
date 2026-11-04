
"use strict";

/*
==================================================
PLAN TRACKER - AUTOMATIC LOCAL STORAGE SYSTEM
==================================================

Features:
1. Save plans in browser LocalStorage.
2. Automatically backup latest data after every save.
3. Automatically load saved data when application opens.
4. Recover data if main storage is missing or corrupted.
5. Preserve corrupted data separately.
6. Manual JSON backup download.
7. Manual JSON restore/import.
8. Support old plans.json format.
9. No automatic file download or upload.

==================================================
*/

const PlanStorage = (() => {

    /* ==========================================
       STORAGE KEYS
    ========================================== */

    const STORAGE_KEY = "planTrackerData_v1";

    const AUTO_BACKUP_KEY = "planTrackerAutoBackup_v1";

    const CORRUPT_DATA_KEY = "planTrackerCorruptData_v1";

    const STORAGE_VERSION = 1;


    /* ==========================================
       DATE VALIDATION
    ========================================== */

    function isValidDate(value) {

        if (typeof value !== "string") {
            return false;
        }

        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return false;
        }

        const date = new Date(value + "T12:00:00");

        return (
            !Number.isNaN(date.getTime()) &&
            date.getFullYear() === Number(value.slice(0, 4)) &&
            date.getMonth() + 1 === Number(value.slice(5, 7)) &&
            date.getDate() === Number(value.slice(8, 10))
        );
    }


    /* ==========================================
       PLAN VALIDATION
    ========================================== */

    function validatePlans(plans) {

        if (!Array.isArray(plans)) {
            return false;
        }

        const ids = new Set();

        for (const plan of plans) {

            if (
                !plan ||
                typeof plan !== "object" ||
                Array.isArray(plan)
            ) {
                return false;
            }

            if (
                typeof plan.id !== "string" ||
                !plan.id.trim() ||
                ids.has(plan.id)
            ) {
                return false;
            }

            ids.add(plan.id);

            if (
                typeof plan.name !== "string" ||
                !plan.name.trim()
            ) {
                return false;
            }

            if (
                !isValidDate(plan.start) ||
                !isValidDate(plan.end)
            ) {
                return false;
            }

            if (plan.start > plan.end) {
                return false;
            }

            if (!Array.isArray(plan.done)) {
                return false;
            }

            for (const completedDate of plan.done) {

                if (!isValidDate(completedDate)) {
                    return false;
                }

                if (
                    completedDate < plan.start ||
                    completedDate > plan.end
                ) {
                    return false;
                }
            }
        }

        return true;
    }


    /* ==========================================
       EXTRACT AND NORMALIZE PLAN DATA
    ========================================== */

    function extractPlans(data) {

        let plans;

        if (Array.isArray(data)) {

            plans = data;

        } else if (
            data &&
            typeof data === "object" &&
            Array.isArray(data.plans)
        ) {

            plans = data.plans;

        } else {

            throw new Error(
                "Invalid backup format. Plans array not found."
            );
        }

        if (!validatePlans(plans)) {

            throw new Error(
                "Backup contains invalid plan data."
            );
        }

        return plans.map(plan => ({
            id: plan.id,
            name: plan.name,
            start: plan.start,
            end: plan.end,
            done: [...new Set(plan.done)]
        }));
    }


    /* ==========================================
       CREATE STORAGE SNAPSHOT
    ========================================== */

    function createSnapshot(plans) {

        return {
            version: STORAGE_VERSION,
            createdAt: new Date().toISOString(),
            plans: plans
        };
    }


    /* ==========================================
       READ AND VALIDATE STORAGE DATA
    ========================================== */

    function readValidData(key) {

        try {

            const rawData = localStorage.getItem(key);

            if (rawData === null) {

                return {
                    exists: false,
                    valid: false,
                    plans: null,
                    raw: null
                };
            }

            const parsedData = JSON.parse(rawData);

            const plans = extractPlans(parsedData);

            return {
                exists: true,
                valid: true,
                plans: plans,
                raw: rawData
            };

        } catch (error) {

            let rawData = null;

            try {
                rawData = localStorage.getItem(key);
            } catch (_) {
                // Ignore secondary read errors.
            }

            return {
                exists: rawData !== null,
                valid: false,
                plans: null,
                raw: rawData,
                error: error
            };
        }
    }


    /* ==========================================
       PRESERVE CORRUPTED DATA
    ========================================== */

    function preserveCorruptData(rawData) {

        if (
            rawData === null ||
            rawData === undefined
        ) {
            return false;
        }

        try {

            const existing = localStorage.getItem(
                CORRUPT_DATA_KEY
            );

            let history = [];

            if (existing) {

                try {

                    const parsed = JSON.parse(existing);

                    if (Array.isArray(parsed)) {
                        history = parsed;
                    }

                } catch (_) {

                    history = [];
                }
            }

            history.push({
                savedAt: new Date().toISOString(),
                rawData: rawData
            });

            history = history.slice(-5);

            localStorage.setItem(
                CORRUPT_DATA_KEY,
                JSON.stringify(history)
            );

            return true;

        } catch (error) {

            console.error(
                "Unable to preserve corrupted data:",
                error
            );

            return false;
        }
    }


    /* ==========================================
       CREATE AUTOMATIC BACKUP
    ========================================== */

    function createAutomaticBackup(plans) {

        try {

            if (!validatePlans(plans)) {
                return false;
            }

            const snapshot = createSnapshot(plans);

            localStorage.setItem(
                AUTO_BACKUP_KEY,
                JSON.stringify(snapshot)
            );

            console.log(
                "Automatic backup updated successfully."
            );

            return true;

        } catch (error) {

            console.error(
                "Automatic backup failed:",
                error
            );

            return false;
        }
    }


    /* ==========================================
       READ AUTOMATIC BACKUP
    ========================================== */

    function readAutomaticBackup() {

        return readValidData(AUTO_BACKUP_KEY);
    }


    /* ==========================================
       LOAD PLANS
    ========================================== */

    function load() {

        try {

            const mainData = readValidData(STORAGE_KEY);

            /*
            CASE 1:
            Main data is valid.

            Load the plans and synchronize the
            automatic backup with the latest data.
            */

            if (mainData.valid) {

                createAutomaticBackup(mainData.plans);

                return {
                    success: true,
                    plans: mainData.plans,
                    recovered: false,
                    message: "Plans loaded successfully."
                };
            }


            /*
            CASE 2:
            Main data is missing or corrupted.

            Preserve corrupted data if available.
            */

            if (
                mainData.exists &&
                !mainData.valid
            ) {

                console.warn(
                    "Main storage is corrupted. Trying automatic recovery."
                );

                preserveCorruptData(mainData.raw);
            }


            /*
            CASE 3:
            Recover from automatic backup.
            */

            const backupData = readAutomaticBackup();

            if (backupData.valid) {

                const recoveredSnapshot = createSnapshot(
                    backupData.plans
                );

                localStorage.setItem(
                    STORAGE_KEY,
                    JSON.stringify(recoveredSnapshot)
                );

                return {
                    success: true,
                    plans: backupData.plans,
                    recovered: true,
                    message: "Plans automatically recovered from backup."
                };
            }


            /*
            CASE 4:
            Existing data is invalid and no backup
            is available.
            */

            if (
                mainData.exists ||
                backupData.exists
            ) {

                console.error(
                    "Main storage and automatic backup are invalid."
                );

                return {
                    success: false,
                    plans: [],
                    recovered: false,
                    message: "Unable to recover saved plans."
                };
            }


            /*
            CASE 5:
            First application launch.

            Initialize empty storage and backup.
            */

            const emptySnapshot = createSnapshot([]);

            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(emptySnapshot)
            );

            createAutomaticBackup([]);

            return {
                success: true,
                plans: [],
                recovered: false,
                message: "New Plan Tracker storage initialized."
            };

        } catch (error) {

            console.error("LOAD ERROR:", error);

            return {
                success: false,
                plans: [],
                recovered: false,
                message: "Unable to load plans from LocalStorage."
            };
        }
    }


    /* ==========================================
       SAVE PLANS
    ========================================== */

    function save(plans) {

        try {

            if (!validatePlans(plans)) {

                throw new Error(
                    "Invalid plan data. Save operation cancelled."
                );
            }

            /*
            STEP 1:
            Prepare the latest snapshot.
            */

            const snapshot = createSnapshot(plans);

            const snapshotJSON = JSON.stringify(snapshot);


            /*
            STEP 2:
            Save the latest plans to main storage.
            */

            localStorage.setItem(
                STORAGE_KEY,
                snapshotJSON
            );


            /*
            STEP 3:
            Verify that main data was saved.
            */

            const savedData = readValidData(STORAGE_KEY);

            if (!savedData.valid) {

                throw new Error(
                    "Unable to verify saved plan data."
                );
            }


            /*
            STEP 4:
            Immediately create automatic backup
            of the latest successfully saved data.
            */

            const backupCreated = createAutomaticBackup(
                savedData.plans
            );

            if (!backupCreated) {

                console.warn(
                    "Plans saved, but automatic backup could not be updated."
                );
            }


            console.log(
                "Plans saved successfully."
            );

            return true;

        } catch (error) {

            console.error("SAVE ERROR:", error);

            return false;
        }
    }


    /* ==========================================
       MANUAL BACKUP - DOWNLOAD JSON
    ========================================== */

    function exportBackup() {

        try {

            const currentData = readValidData(STORAGE_KEY);

            if (!currentData.valid) {

                throw new Error(
                    "No valid plan data available for backup."
                );
            }

            const backupData = {

                application: "Plan Tracker",

                version: STORAGE_VERSION,

                exportedAt: new Date().toISOString(),

                plans: currentData.plans
            };

            const json = JSON.stringify(
                backupData,
                null,
                4
            );

            const blob = new Blob(
                [json],
                {
                    type: "application/json"
                }
            );

            const url = URL.createObjectURL(blob);

            const link = document.createElement("a");

            const date = new Date()
                .toISOString()
                .slice(0, 10);

            link.href = url;

            link.download =
                `plan-tracker-backup-${date}.json`;

            document.body.appendChild(link);

            link.click();

            link.remove();

            setTimeout(() => {
                URL.revokeObjectURL(url);
            }, 1000);

            return {
                success: true,
                message: "Backup downloaded successfully."
            };

        } catch (error) {

            console.error("BACKUP ERROR:", error);

            return {
                success: false,
                message: error.message ||
                    "Unable to create backup."
            };
        }
    }


    /* ==========================================
       MANUAL RESTORE - IMPORT JSON
    ========================================== */

    async function importBackup(file) {

        try {

            if (!file) {

                throw new Error(
                    "Please select a backup file."
                );
            }

            if (
                file.type !== "application/json" &&
                !file.name.toLowerCase().endsWith(".json")
            ) {

                throw new Error(
                    "Please select a valid JSON file."
                );
            }

            const fileText = await file.text();

            let parsedData;

            try {

                parsedData = JSON.parse(fileText);

            } catch (_) {

                throw new Error(
                    "Invalid JSON file. File could not be read."
                );
            }


            /*
            Validate imported data before changing
            existing storage.
            */

            const importedPlans = extractPlans(parsedData);


            /*
            Preserve current data before restore.
            */

            const currentData = readValidData(STORAGE_KEY);

            if (currentData.valid) {

                createAutomaticBackup(currentData.plans);

            } else if (currentData.exists) {

                preserveCorruptData(currentData.raw);
            }


            /*
            Save restored data to main storage.
            */

            const restoredSnapshot = createSnapshot(
                importedPlans
            );

            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(restoredSnapshot)
            );


            /*
            Synchronize automatic backup with
            the successfully restored data.
            */

            createAutomaticBackup(importedPlans);

            return {
                success: true,
                plans: importedPlans,
                message: "Backup restored successfully."
            };

        } catch (error) {

            console.error("RESTORE ERROR:", error);

            return {
                success: false,
                plans: null,
                message: error.message ||
                    "Unable to restore backup."
            };
        }
    }


    /* ==========================================
       GET STORAGE INFORMATION
    ========================================== */

    function getStorageInfo() {

        const mainData = readValidData(STORAGE_KEY);

        const backupData = readAutomaticBackup();

        return {

            mainAvailable: mainData.valid,

            automaticBackupAvailable: backupData.valid,

            planCount: mainData.valid
                ? mainData.plans.length
                : 0
        };
    }


    /* ==========================================
       PUBLIC METHODS
    ========================================== */

    return {

        load: load,

        save: save,

        exportBackup: exportBackup,

        importBackup: importBackup,

        getStorageInfo: getStorageInfo

    };

})();
