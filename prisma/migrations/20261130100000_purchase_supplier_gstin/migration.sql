-- Purchase bills saved before the supplier's GSTIN was entered kept a blank GSTIN, so their ITC was
-- left out of GSTR-3B. Fill it in from the supplier, except in closed (locked) periods.
UPDATE `purchase_bill` b
  JOIN `party` p ON p.`id` = b.`partyId`
  JOIN `company` c ON c.`id` = b.`companyId`
SET b.`partyGstin` = p.`gstin`
WHERE b.`partyGstin` = '' AND p.`gstin` <> '' AND (c.`lockedUntil` IS NULL OR b.`billDate` > c.`lockedUntil`);
