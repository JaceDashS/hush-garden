import * as Location from "expo-location";
import { freshCoordinates } from "./coordinates";

/**
 * Asks for the device location after the user agreed on the consent card. Returns rounded coordinates of where the
 * device is now, or null; the server then uses the IP region.
 */
export const requestCoordinates = () => freshCoordinates(Location, Location.Accuracy.Low);
