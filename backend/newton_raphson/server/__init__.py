import logging

from ..compute import initialize_logging


initialize_logging(parent_logger_name=__name__, log_level=logging.INFO)
