import React from 'react';
import { SvgIcon, SvgIconProps } from '@mui/material';

const SeatbeltIcon = (props: SvgIconProps) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* Car seat back */}
    <path
      d="M8 3h8c0.6 0 1 0.4 1 1v7h-10V4c0-0.6 0.4-1 1-1z"
      fill="currentColor"
      opacity="0.3"
    />

    {/* Car seat base */}
    <path
      d="M6 10h12v7c0 0.6-0.4 1-1 1H7c-0.6 0-1-0.4-1-1v-7z"
      fill="currentColor"
      opacity="0.3"
    />

    {/* Shoulder strap */}
    <path
      d="M5 4L19 18"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />

    {/* Lap belt */}
    <path
      d="M6 17h9"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />

    {/* Buckle */}
    <rect
      x="14"
      y="16"
      width="2"
      height="4"
      fill="currentColor"
      transform="rotate(45 14 16)"
    />

    {/* Buckle button */}
    <circle
      cx="15"
      cy="18"
      r="0.5"
      fill="white"
    />
  </SvgIcon>
);

export default SeatbeltIcon;
