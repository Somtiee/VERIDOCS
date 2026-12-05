import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

export default function AppNotFound() {
  return (
    <div className="py-10">
      <h1 className="sr-only">This record could not be verified</h1>
      <EmptyState
        title="This record could not be verified"
        action={
          <ButtonLink href="/app/credentials" variant="secondary">
            Back to credentials
          </ButtonLink>
        }
      >
        No demo credential or policy matches this address.
      </EmptyState>
    </div>
  );
}
