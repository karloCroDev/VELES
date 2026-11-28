import * as React from "react";
import { cn } from "@/lib/utils";

export type MascotPose = "logo" | "assessor" | "terminal" | "registry";

export interface HedgehogMascotProps extends React.SVGProps<SVGSVGElement> {
  pose?: MascotPose;
}

/**
 * Hand-drawn flat-color hedgehog mascot illustrations per DESIGN.md:
 * - "logo": Compact hedgehog head alongside the VELES wordmark
 * - "assessor": Hedgehog in inspector lab coat holding clipboard & magnifying glass
 * - "terminal": Hedgehog at ZK terminal verifying Groth16 proofs
 * - "registry": Hedgehog with maritime/vehicle survey helmet and seal
 */
export function HedgehogMascot({
  pose = "assessor",
  className,
  ...props
}: HedgehogMascotProps) {
  if (pose === "logo") {
    return (
      <svg
        viewBox="0 0 40 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn("h-8 w-auto shrink-0", className)}
        aria-hidden="true"
        {...props}
      >
        {/* Quills */}
        <path
          d="M5 24C4 16 8 8 17 6L15 3L21 5L25 2L28 6L33 4L34 10L38 11L35 17C36 22 33 27 27 29H9C6 29 5 27 5 24Z"
          fill="#33342d"
          stroke="#23251d"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        {/* Face / Snout */}
        <path
          d="M17 14C24 14 31 17 34 22C31 27 24 29 16 29C12 29 10 25 11 20C12 16 14 14 17 14Z"
          fill="#eeefe9"
          stroke="#23251d"
          strokeWidth="1.75"
        />
        {/* Ear */}
        <circle
          cx="15"
          cy="15"
          r="3"
          fill="#e5e7e0"
          stroke="#23251d"
          strokeWidth="1.5"
        />
        {/* Eye & Glasses */}
        <circle
          cx="24"
          cy="20"
          r="3.2"
          fill="#ffffff"
          stroke="#23251d"
          strokeWidth="1.5"
        />
        <circle cx="24.5" cy="20" r="1.4" fill="#23251d" />
        {/* Inspector Badge Star */}
        <circle
          cx="14"
          cy="24"
          r="2.5"
          fill="#f7a501"
          stroke="#23251d"
          strokeWidth="1.2"
        />
        {/* Nose tip */}
        <circle cx="34.5" cy="22" r="2.2" fill="#23251d" />
      </svg>
    );
  }

  if (pose === "terminal") {
    return (
      <svg
        viewBox="0 0 120 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn("h-20 w-auto shrink-0", className)}
        aria-hidden="true"
        {...props}
      >
        {/* Desk line */}
        <path d="M8 84H112" stroke="#bfc1b7" strokeWidth="2" strokeLinecap="round" />
        {/* Hedgehog body & quills */}
        <path
          d="M18 68C14 50 22 32 38 28L35 21L45 25L51 19L56 26L64 23L64 32C68 42 66 58 60 72H22C19 72 18 70 18 68Z"
          fill="#33342d"
          stroke="#23251d"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Lab coat torso */}
        <path
          d="M26 52H58L62 84H22L26 52Z"
          fill="#ffffff"
          stroke="#23251d"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Snout */}
        <path
          d="M38 35C50 35 61 40 65 47C60 53 50 56 38 55C31 54 29 48 31 42C32 38 35 35 38 35Z"
          fill="#eeefe9"
          stroke="#23251d"
          strokeWidth="2"
        />
        {/* Glasses */}
        <circle cx="51" cy="44" r="4.5" fill="#ffffff" stroke="#23251d" strokeWidth="1.75" />
        <circle cx="52" cy="44" r="1.8" fill="#23251d" />
        <circle cx="65" cy="47" r="2.6" fill="#23251d" />
        {/* Terminal laptop */}
        <path
          d="M68 84H106L112 56H80L74 84"
          fill="#23251d"
          stroke="#23251d"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* ZK green indicator on laptop */}
        <circle cx="94" cy="69" r="4" fill="#f7a501" />
        <path d="M54 66L75 76" stroke="#23251d" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (pose === "registry") {
    return (
      <svg
        viewBox="0 0 120 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn("h-20 w-auto shrink-0", className)}
        aria-hidden="true"
        {...props}
      >
        <path d="M12 84H108" stroke="#bfc1b7" strokeWidth="2" strokeLinecap="round" />
        {/* Quills */}
        <path
          d="M24 72C18 54 24 36 40 31L46 27L58 31C66 40 68 56 62 74H24Z"
          fill="#33342d"
          stroke="#23251d"
          strokeWidth="2"
        />
        {/* Inspector hard hat */}
        <path
          d="M30 33C32 21 44 17 55 21C62 24 65 30 66 35L26 35L30 33Z"
          fill="#f7a501"
          stroke="#23251d"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Face */}
        <path
          d="M42 36C54 36 65 41 69 48C64 55 54 57 42 56C35 55 33 49 35 43C36 39 39 36 42 36Z"
          fill="#eeefe9"
          stroke="#23251d"
          strokeWidth="2"
        />
        <circle cx="55" cy="45" r="2" fill="#23251d" />
        <circle cx="69" cy="48" r="2.6" fill="#23251d" />
        {/* Coat + Shield Credential */}
        <path
          d="M30 55H62L66 84H26L30 55Z"
          fill="#fcfcfa"
          stroke="#23251d"
          strokeWidth="2"
        />
        <path
          d="M78 46L92 41L106 46V62C106 71 92 78 92 78C92 78 78 71 78 62V46Z"
          fill="#d9eddf"
          stroke="#23251d"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M86 59L90 63L98 54"
          stroke="#2c8c66"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Default: "assessor" (lab coat hedgehog with damage inspection clipboard & magnifier)
  return (
    <svg
      viewBox="0 0 120 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("h-20 w-auto shrink-0", className)}
      aria-hidden="true"
      {...props}
    >
      <path d="M10 86H110" stroke="#bfc1b7" strokeWidth="2" strokeLinecap="round" />
      {/* Quills */}
      <path
        d="M20 70C15 50 23 30 40 25L37 18L47 22L54 16L59 24L68 21L67 31C72 42 70 58 63 74H24C21 74 20 72 20 70Z"
        fill="#33342d"
        stroke="#23251d"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Snout */}
      <path
        d="M42 33C55 33 67 38 71 46C66 53 55 56 42 55C34 54 32 48 34 41C35 36 38 33 42 33Z"
        fill="#eeefe9"
        stroke="#23251d"
        strokeWidth="2"
      />
      {/* Ear */}
      <circle cx="38" cy="34" r="4" fill="#e5e7e0" stroke="#23251d" strokeWidth="1.75" />
      {/* Glasses */}
      <circle cx="56" cy="43" r="4.8" fill="#ffffff" stroke="#23251d" strokeWidth="1.75" />
      <circle cx="57" cy="43" r="2" fill="#23251d" />
      <circle cx="71" cy="46" r="2.8" fill="#23251d" />
      {/* Lab coat */}
      <path
        d="M28 54H64L69 86H24L28 54Z"
        fill="#ffffff"
        stroke="#23251d"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Lapel & Yellow Badge */}
      <path d="M46 54V86" stroke="#bfc1b7" strokeWidth="1.75" />
      <circle cx="38" cy="65" r="3.5" fill="#f7a501" stroke="#23251d" strokeWidth="1.5" />
      {/* Inspection Clipboard */}
      <rect
        x="76"
        y="46"
        width="26"
        height="34"
        rx="3"
        fill="#fcfcfa"
        stroke="#23251d"
        strokeWidth="2"
      />
      <rect
        x="83"
        y="43"
        width="12"
        height="5"
        rx="1.5"
        fill="#f7a501"
        stroke="#23251d"
        strokeWidth="1.5"
      />
      <path d="M82 56H96M82 62H96M82 68H91" stroke="#4d4f46" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}
