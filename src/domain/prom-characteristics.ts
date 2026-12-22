export interface PromCharacteristic {
  name: string;
  value: string;
  unit: string | null;
}

export interface PromCharacteristics {
  vendor: string | null;
  country: string | null;
  attributes: PromCharacteristic[];
}
