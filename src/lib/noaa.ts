export const NOAA_STATION_ID = "8515786";
export const STATION_TIME_ZONE = "America/New_York";

const DATAGETTER_URL =
	"https://api.tidesandcurrents.noaa.gov/api/prod/datagetter";

/** NOAA asks API consumers to identify themselves via `application` */
const APPLICATION = "harbortides.app";

export type TideType = "H" | "L";

export type TideEntry = {
	/** Station-local date, e.g. "2026/01/01" */
	date: string;
	/** Station-local 24-hour time, e.g. "02:45" */
	time: string;
	heightFt: number;
	type: TideType;
};

export function buildTideUrl(year: number): string {
	const params = new URLSearchParams({
		product: "predictions",
		application: APPLICATION,
		station: NOAA_STATION_ID,
		begin_date: `${year}0101`,
		end_date: `${year}1231`,
		datum: "MSL",
		time_zone: "lst_ldt",
		units: "english",
		// Extremes only — the default is the 6-minute series, ~87k rows a year
		interval: "hilo",
		format: "json",
	});
	return `${DATAGETTER_URL}?${params}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

/** Station-local timestamp, e.g. "2027-01-01 06:09" */
const TIMESTAMP_PATTERN = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})$/;

function parsePrediction(value: unknown): TideEntry {
	if (!isRecord(value)) {
		throw new Error("NOAA parse error: prediction is not an object");
	}

	const { t, v, type } = value;
	if (typeof t !== "string") {
		throw new Error("NOAA parse error: prediction is missing <t>");
	}
	const timestamp = TIMESTAMP_PATTERN.exec(t);
	if (!timestamp) {
		throw new Error(`NOAA parse error: unexpected timestamp "${t}"`);
	}
	if (typeof v !== "string") {
		throw new Error("NOAA parse error: prediction is missing <v>");
	}
	const heightFt = Number(v);
	if (!Number.isFinite(heightFt)) {
		throw new Error(`NOAA parse error: height "${v}" is not a number`);
	}
	if (type !== "H" && type !== "L") {
		throw new Error(`NOAA parse error: unexpected type "${String(type)}"`);
	}

	const [, year, month, day, time] = timestamp;
	return { date: `${year}/${month}/${day}`, time, heightFt, type };
}

export function parseTidePredictions(json: string): TideEntry[] {
	let payload: unknown;
	try {
		payload = JSON.parse(json);
	} catch {
		throw new Error("NOAA parse error: response is not valid JSON");
	}
	if (!isRecord(payload)) {
		throw new Error("NOAA parse error: response is not an object");
	}
	// Rejected requests carry an error body; the status is usually 4xx but
	// NOAA has historically returned some of these as 200.
	if (isRecord(payload.error) && typeof payload.error.message === "string") {
		throw new Error(`NOAA error: ${payload.error.message.trim()}`);
	}
	if (!Array.isArray(payload.predictions)) {
		throw new Error("NOAA parse error: no predictions array in response");
	}

	const entries = payload.predictions.map(parsePrediction);
	if (entries.length === 0) {
		throw new Error("NOAA parse error: no tide entries found in response");
	}
	return entries;
}

export async function fetchTideYear(year: number): Promise<TideEntry[]> {
	const response = await fetch(buildTideUrl(year));
	if (!response.ok) {
		throw new Error(`NOAA request failed: ${response.status} for ${year}`);
	}
	return parseTidePredictions(await response.text());
}
