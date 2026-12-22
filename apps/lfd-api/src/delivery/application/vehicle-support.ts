import type { VehiclePayload } from "@lfd/backoffice-contracts";

import { Vehicle } from "../domain/entities/vehicle.js";
import {
  LicensePlateAlreadyInServiceError,
  VehicleNotFoundError,
} from "../domain/errors/delivery-errors.js";
import type { VehicleRepository } from "../domain/ports/vehicle.repository.js";

/**
 * Les gardes que plusieurs cas de la flotte partagent.
 */

/** @throws {VehicleNotFoundError} */
export async function loadVehicle(vehicles: VehicleRepository, id: string): Promise<Vehicle> {
  const vehicle = await vehicles.load(id);
  if (vehicle === null) {
    throw new VehicleNotFoundError(id);
  }
  return vehicle;
}

/**
 * Refuse d'écrire un véhicule EN SERVICE dont la plaque est déjà portée par un
 * autre véhicule en service — en nommant ce dernier. Un véhicule retiré ne
 * compte pas : l'index partiel ne le voit pas non plus. Un véhicule SANS plaque
 * non plus : il n'a rien à disputer, et l'index tient deux `NULL` pour distincts.
 *
 * @throws {LicensePlateAlreadyInServiceError}
 */
export async function ensurePlateFree(
  vehicles: VehicleRepository,
  vehicle: Vehicle,
): Promise<void> {
  const plate = vehicle.plate;
  if (!vehicle.inService || plate === null) {
    return;
  }
  const holder = await vehicles.inServiceHolderOf(plate, vehicle.id);
  if (holder !== null) {
    throw new LicensePlateAlreadyInServiceError(plate.value, holder);
  }
}

/**
 * Un véhicule neuf, en service, tel que la fiche le décrit — la même
 * construction pour l'ajout direct et pour un candidat acheté (B-D2) : un
 * véhicule entre dans la flotte d'une seule façon.
 *
 * @throws {InvalidLicensePlateError} @throws {InvalidVehicleNameError}
 * @throws {InvalidCargoDimensionsError} @throws {InvalidRefrigerationError}
 * @throws {RefrigeratedVolumeExceedsCargoError} @throws {InvalidVehicleEnergyError}
 * @throws {InvalidWheelArchesError} @throws {WheelArchesWithoutCargoError}
 */
export function registerVehicle(payload: VehiclePayload, id: string, at: Date): Vehicle {
  return Vehicle.register({
    id,
    name: payload.name,
    plate: payload.plate,
    cargo: payload.cargo,
    wheelArches: payload.wheelArches,
    refrigeration: payload.refrigeration,
    energy: payload.energy,
    allowedZoneIds: payload.allowedZoneIds,
    at,
  });
}

/**
 * Fait entrer le véhicule dans la flotte : plaque libre, puis écriture. À
 * appeler DANS l'unité de travail de l'appelant, qui publie ensuite
 * `VehicleAddedEvent` — le handler qui écrit est celui qui trace.
 *
 * @throws {LicensePlateAlreadyInServiceError}
 */
export async function enterFleet(vehicles: VehicleRepository, vehicle: Vehicle): Promise<void> {
  await ensurePlateFree(vehicles, vehicle);
  await vehicles.save(vehicle);
}
