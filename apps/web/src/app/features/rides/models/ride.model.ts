export type RideDirection = 'TO_CAMPUS' | 'FROM_CAMPUS';

export type RideStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';

export interface Ride {
  id: string;
  driverId: string;
  meetingPointId: string;
  direction: RideDirection;
  departureTime: string;
  totalSeats: number;
  availableSeats: number;
  status: RideStatus;
}

export interface CreateRideInput {
  meetingPointId: string;
  direction: RideDirection;
  departureTime: string;
  totalSeats: number;
}
