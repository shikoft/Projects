export async function expireBookings(tx) {
  const stamp = new Date().toISOString();
  await tx.run("UPDATE payments SET state='VOID' WHERE purpose='BOOKING' AND state='PENDING' AND target IN (SELECT id FROM bookings WHERE state='HOLD' AND expiry<=?)", stamp);
  await tx.run("UPDATE bookings SET state='EXPIRED' WHERE state='HOLD' AND expiry<=?", stamp);
}
