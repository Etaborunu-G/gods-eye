from enum import Enum
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

class ObjectType(str, Enum):
    SATELLITE = "satellite"
    AIRCRAFT = "aircraft"
    SHIP = "ship"

class Telemetry(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False, str_strip_whitespace=True)
    object_id: str = Field(min_length=1, max_length=128)
    object_type: ObjectType
    timestamp: AwareDatetime
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    altitude_m: float
    speed_mps: float = Field(ge=0)
    heading_deg: float = Field(ge=0, lt=360)
