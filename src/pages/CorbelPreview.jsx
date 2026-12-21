import CorbelDashboard from "../components/ui/corbel-sales-dashboard";

export default function CorbelPreview() {
  return (
    <div className="min-h-screen w-full">
      <CorbelDashboard storeName="Ember House" ownerName="Admin" palette="mono" />
    </div>
  );
}
