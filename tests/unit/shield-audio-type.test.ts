import { describe, expect, it } from "vitest";
import { AUDIO_TYPES } from "@/lib/ai/media";
import { audioTypeFor } from "@/lib/shield/audio-type";

describe("naming the type of a chosen voice note", () => {
  it.each([
    ["", "PTT-20261216-WA0001.opus", "audio/ogg"],
    ["application/octet-stream", "note.ogg", "audio/ogg"],
    ["audio/opus", "note.OPUS", "audio/ogg"],
    ["application/octet-stream", "Voice 001.m4a", "audio/mp4"],
    ["audio/x-wav", "note.wav", "audio/wav"],
    ["audio/mp3", "note.mp3", "audio/mpeg"],
    ["audio/ogg; codecs=opus", "note.ogg", "audio/ogg"],
    ["audio/x-m4a", "note.m4a", "audio/x-m4a"],
  ])("reads %j for %s as %s", (reported, name, expected) => {
    const type = audioTypeFor(reported, name);
    expect(type).toBe(expected);
    expect(AUDIO_TYPES as readonly string[]).toContain(type);
  });

  it("leaves a file that is not audio for the server to refuse", () => {
    expect(audioTypeFor("application/pdf", "invoice.pdf")).toBe("application/pdf");
    expect(AUDIO_TYPES as readonly string[]).not.toContain(audioTypeFor("", "notes"));
  });
});
