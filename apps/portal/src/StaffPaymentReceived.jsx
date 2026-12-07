import React from 'react';
import { useLocation } from 'react-router-dom';
import { Notice, PageHeading } from './UiParts.jsx';
import { staffReturnView } from './staffPaymentReturn.js';

// Where a customer lands after paying a payment link a Guild staff member made for them. A standalone page: no sign-in, no sidebar, no portal data.
export default function StaffPaymentReceived() {
  const { search } = useLocation();
  const view = staffReturnView(search);
  return (
    <main className="page narrow-page">
      <PageHeading eyebrow={view.eyebrow} title={view.title} />
      <Notice title={view.notice}>{view.message}</Notice>
    </main>
  );
}
