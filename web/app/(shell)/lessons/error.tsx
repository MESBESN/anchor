"use client";

import { Button } from "@/components/Button";
import { AlertIcon } from "@/components/icons";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="error-state" role="alert">
      <div className="error-state-icon">
        <AlertIcon size={20} />
      </div>
      <div>
        <p className="text-body" style={{ fontWeight: 600 }}>
          Couldn't load your lessons
        </p>
        <p className="text-description">Something went wrong reaching the database. Try again.</p>
      </div>
      <Button variant="secondary" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
