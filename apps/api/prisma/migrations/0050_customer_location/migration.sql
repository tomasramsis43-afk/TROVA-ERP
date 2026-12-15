-- Customer location on the map (latitude/longitude), recorded on site by a representative or entered by the office.
ALTER TABLE "Customer" ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION,
ADD COLUMN "locationSetAt" TIMESTAMP(3);
