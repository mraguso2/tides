import { describe, expect, it } from "vitest";
import { buildTideUrl, fetchTideYear, parseTidePredictions } from "./noaa";

// Mirrors the real response's spacing
const SAMPLE_JSON = `{ "predictions" : [
{"t":"2026-01-01 02:45", "v":"-3.840", "type":"L"},{"t":"2026-01-01 08:53", "v":"4.400", "type":"H"}]}`;

describe("parseTidePredictions", () => {
	it("parses predictions into typed entries", () => {
		expect(parseTidePredictions(SAMPLE_JSON)).toEqual([
			{ date: "2026/01/01", time: "02:45", heightFt: -3.84, type: "L" },
			{ date: "2026/01/01", time: "08:53", heightFt: 4.4, type: "H" },
		]);
	});

	it("throws when the response contains no predictions", () => {
		expect(() => parseTidePredictions('{"predictions":[]}')).toThrow(
			/no tide entries/,
		);
	});

	it("throws when the predictions array is absent", () => {
		expect(() => parseTidePredictions("{}")).toThrow(/no predictions array/);
	});

	it("surfaces a NOAA error body", () => {
		const json =
			'{"error": {"message":" The station is not a valid station."}}';
		expect(() => parseTidePredictions(json)).toThrow(
			/NOAA error: The station is not a valid station\./,
		);
	});

	// The retired predictiondownload.cgi endpoint answered with an HTML 404
	// page, which this is the parse-level signature of.
	it("throws when the response is not JSON", () => {
		expect(() => parseTidePredictions("<!DOCTYPE html>")).toThrow(
			/not valid JSON/,
		);
	});

	it("throws on a missing field", () => {
		expect(() => parseTidePredictions('{"predictions":[{"v":"1.0"}]}')).toThrow(
			/missing <t>/,
		);
	});

	it("throws on an unexpected timestamp format", () => {
		const json =
			'{"predictions":[{"t":"2026/01/01 02:45","v":"1.0","type":"L"}]}';
		expect(() => parseTidePredictions(json)).toThrow(/unexpected timestamp/);
	});

	it("throws on an unexpected tide type", () => {
		const json = SAMPLE_JSON.replace('"type":"L"', '"type":"X"');
		expect(() => parseTidePredictions(json)).toThrow(/unexpected type "X"/);
	});

	it("throws on a non-numeric height", () => {
		const json = SAMPLE_JSON.replace('"v":"-3.840"', '"v":"n/a"');
		expect(() => parseTidePredictions(json)).toThrow(/not a number/);
	});
});

describe("buildTideUrl", () => {
	it("requests a full year of extremes for the Eatons Neck station", () => {
		const url = new URL(buildTideUrl(2027));
		expect(url.origin + url.pathname).toBe(
			"https://api.tidesandcurrents.noaa.gov/api/prod/datagetter",
		);
		expect(Object.fromEntries(url.searchParams)).toMatchObject({
			product: "predictions",
			station: "8515786",
			begin_date: "20270101",
			end_date: "20271231",
			interval: "hilo",
			format: "json",
		});
	});
});

// Opt in with NOAA_LIVE=1 — the only test that would catch NOAA retiring or
// moving the endpoint, which no amount of fixture parsing can. Skipped by
// default so the suite stays offline and deterministic.
describe("fetchTideYear (live NOAA)", () => {
	it.runIf(process.env.NOAA_LIVE === "1")(
		"returns a full year of predictions",
		async () => {
			const year = new Date().getFullYear() + 1;
			const entries = await fetchTideYear(year);

			expect(entries.length).toBeGreaterThan(1300);
			expect(entries[0].date).toBe(`${year}/01/01`);
			expect(entries.at(-1)?.date).toBe(`${year}/12/31`);
		},
		30_000,
	);
});
