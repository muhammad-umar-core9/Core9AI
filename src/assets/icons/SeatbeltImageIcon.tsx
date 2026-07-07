import React from 'react';
import { Box, BoxProps } from '@mui/material';
import seatbeltImage from '../images/seatbelt.png';

interface SeatbeltImageIconProps extends Omit<BoxProps, 'children'> {
  fontSize?: number;
}

const SeatbeltImageIcon: React.FC<SeatbeltImageIconProps> = ({ fontSize = 40, ...props }) => {
  return (
    <Box
      sx={{
        width: fontSize,
        height: fontSize,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        ...props.sx
      }}
      {...props}
    >
      <Box
        component="img"
        src={seatbeltImage}
        alt="Seatbelt"
        sx={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
        }}
      />
    </Box>
  );
};

export default SeatbeltImageIcon; 