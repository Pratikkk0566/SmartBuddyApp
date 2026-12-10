import React from "react";
import { Platform } from "react-native";
import { Button, ErrorNotice } from "../../components/ui";
import type { CommentLocation } from "../../services/tasks";
import { useDictation } from "../voice/use-dictation";
export function DictationButton({
  label,
  onText,
  disabled = false,
}: {
  label: string;
  onText: (value: string) => void;
  disabled?: boolean;
}) {
  const speech = useDictation(disabled);
  return (
    <>
      <Button
        title={speech.active ? "Stop dictation" : label}
        secondary
        icon={speech.active ? "stop-circle-outline" : "mic-outline"}
        disabled={disabled}
        busy={speech.state === "starting"}
        onPress={() =>
          speech.active
            ? speech.cancel()
            : speech.start({ onFinal: onText, onPartial: onText })
        }
      />
      <ErrorNotice message={speech.error} />
    </>
  );
}
export async function currentTaskLocation(): Promise<CommentLocation> {
  const location = await import("expo-location");
  const permission = await location.requestForegroundPermissionsAsync();
  if (!permission.granted)
    throw new Error(
      "Location permission was not granted. Add a location name manually or continue without it.",
    );
  if (!(await location.hasServicesEnabledAsync()))
    throw new Error(
      "Turn on device location services to attach your location.",
    );
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const position = await Promise.race([
    location.getCurrentPositionAsync({ accuracy: location.Accuracy.Balanced }),
    new Promise<never>((_, reject) => {
      timeout = setTimeout(
        () =>
          reject(
            new Error(
              "Location timed out. Please try again or enter a location name.",
            ),
          ),
        20000,
      );
    }),
  ]).finally(() => clearTimeout(timeout));
  const { latitude, longitude } = position.coords;
  let name = latitude.toFixed(5) + ", " + longitude.toFixed(5);
  if (Platform.OS !== "web")
    try {
      const address = (
        await location.reverseGeocodeAsync({ latitude, longitude })
      )[0];
      if (address)
        name =
          [
            address.name,
            address.district,
            address.city,
            address.region,
            address.country,
          ]
            .filter(Boolean)
            .join(", ") || name;
    } catch {}
  return { locationName: name, latitude, longitude };
}
