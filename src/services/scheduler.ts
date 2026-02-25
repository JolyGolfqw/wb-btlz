import cron from "node-cron";
import env from "#config/env/env.js";
import { logger } from "#services/logger.js";
import { getDayDate } from "#services/date.js";
import { fetchWbTariffs, resolveCoefficient, resolveWarehouseKey } from "#services/wbTariffs.js";
import { listSpreadsheetIds, listTariffsForDate, upsertSpreadsheetIds, upsertTariffs } from "#services/tariffsRepository.js";
import { updateTariffsSheet } from "#services/googleSheets.js";

export type SchedulerState = {
    lastFetchAt?: Date;
    lastSheetsSyncAt?: Date;
};

const DEFAULT_FETCH_CRON = "0 * * * *";
const DEFAULT_SHEETS_CRON = "10 * * * *";

export async function startScheduler(state: SchedulerState) {
    await ensureSpreadsheetIds();

    await runFetch(state);
    await runSheets(state);

    const fetchCron = env.FETCH_CRON ?? DEFAULT_FETCH_CRON;
    const sheetsCron = env.SHEETS_CRON ?? DEFAULT_SHEETS_CRON;

    cron.schedule(fetchCron, () => void runFetch(state));
    cron.schedule(sheetsCron, () => void runSheets(state));

    logger.info(`Scheduler started. Fetch cron: ${fetchCron}. Sheets cron: ${sheetsCron}.`);
}

let fetchInProgress = false;
let sheetsInProgress = false;

async function runFetch(state: SchedulerState) {
    if (fetchInProgress) {
        logger.warn("Fetch already in progress; skipping");
        return;
    }

    fetchInProgress = true;
    try {
        const now = new Date();
        const dayDate = getDayDate(env.APP_TIMEZONE, now);
        const { items } = await fetchWbTariffs();
        const rows = items.map((item) => {
            const { key, name, id } = resolveWarehouseKey(item);
            const { field, value } = resolveCoefficient(item, env.GOOGLE_SHEETS_COEF_FIELD ?? undefined);
            return {
                day_date: dayDate,
                warehouse_key: key,
                warehouse_name: name,
                warehouse_id: id,
                coef_field: field,
                coef_value: value,
                payload: item,
                source_fetched_at: now,
                updated_at: now,
            };
        });

        await upsertTariffs(rows);
        state.lastFetchAt = now;
        logger.info(`Tariffs upserted for ${dayDate}`);
    } catch (error) {
        logger.error("Failed to fetch tariffs", error);
    } finally {
        fetchInProgress = false;
    }
}

async function runSheets(state: SchedulerState) {
    if (sheetsInProgress) {
        logger.warn("Sheet sync already in progress; skipping");
        return;
    }

    sheetsInProgress = true;
    try {
        await ensureSpreadsheetIds();
        const spreadsheetIds = await listSpreadsheetIds();
        if (spreadsheetIds.length === 0) {
            logger.warn("No spreadsheet IDs configured; skipping sheet sync");
            return;
        }

        const dayDate = getDayDate(env.APP_TIMEZONE);
        const tariffs = await listTariffsForDate(dayDate);
        const rows = tariffs.map((tariff) => ({
            day_date: tariff.day_date,
            warehouse_key: tariff.warehouse_key,
            warehouse_name: tariff.warehouse_name,
            warehouse_id: tariff.warehouse_id,
            coef_field: tariff.coef_field,
            coef_value: tariff.coef_value,
            payload: tariff.payload,
        }));

        for (const spreadsheetId of spreadsheetIds) {
            await updateTariffsSheet(spreadsheetId, rows);
        }

        state.lastSheetsSyncAt = new Date();
    } catch (error) {
        logger.error("Failed to sync sheets", error);
    } finally {
        sheetsInProgress = false;
    }
}

async function ensureSpreadsheetIds() {
    const raw = env.GOOGLE_SHEETS_IDS ?? "";
    const ids = raw
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean);

    if (ids.length === 0) return;

    await upsertSpreadsheetIds(ids);
}
