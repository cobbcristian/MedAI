import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import IntakeSelection from './IntakeSelection';
import GLP1Intake from './flows/GLP1Intake';
import HairLossIntake from './flows/HairLossIntake';
import EDIntake from './flows/EDIntake';
import SkincareIntake from './flows/SkincareIntake';
import RefillIntake from './flows/RefillIntake';
import IntakeConfirmation from './IntakeConfirmation';

const IntakeRouter = () => {
  return (
    <Routes>
      <Route index element={<IntakeSelection />} />
      <Route path="glp1" element={<GLP1Intake />} />
      <Route path="hair-loss" element={<HairLossIntake />} />
      <Route path="ed" element={<EDIntake />} />
      <Route path="skincare" element={<SkincareIntake />} />
      <Route path="refill" element={<RefillIntake />} />
      <Route path="confirmation/:intakeId" element={<IntakeConfirmation />} />
      <Route path="*" element={<Navigate to="/intake" replace />} />
    </Routes>
  );
};

export default IntakeRouter;
